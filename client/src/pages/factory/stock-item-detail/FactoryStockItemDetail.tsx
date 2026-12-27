import { formatNumber } from "@/lib/format";
import { useQuery } from "@tanstack/react-query";
import { factoryPressedColumns, useFactoryDetailRules } from "./factoryStockItemColumnHeaders";
import { RowsExportMenu, type RowsExportSheet } from "@/components/export/RowsExportMenu";
import { EmptyState } from "@/components/ui/page-state";
import { useRoute, useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";

import { ArrowLeft, Printer } from "lucide-react";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { Skeleton } from "@/components/ui/skeleton";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { PageHeader } from "@/components/PageHeader";
import {
  FactoryStockItemCurrentStockCard,
  type PressedEntry,
  type SaleEntry,
  type LoadedEntry,
  type BaleProductDetail,
} from "./FactoryStockItemCurrentStockCard";
import { FactoryStockItemSalesCard } from "./FactoryStockItemSalesCard";
import { FactoryStockItemLoadingCard } from "./FactoryStockItemLoadingCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

/** Files show weights and amounts to two decimals, as numbers a spreadsheet can add up. */
const toCents = (value: number) => Number(value.toFixed(2));

const amountColumn = <T,>(header: string, amount: (row: T) => number) => ({
  header,
  value: (row: T) => toCents(amount(row)),
  type: "number" as const,
});

/** The Pressed, Sales and Loaded tables as worksheets, with their total rows. */
function detailExportSheets(
  data: BaleProductDetail | undefined,
  formatDisplayDate: (date: Date) => string
): RowsExportSheet<unknown>[] {
  if (!data) return [];
  const pressed: RowsExportSheet<PressedEntry> = {
    name: "Pressed",
    rows: data.pressed,
    columns: [
      {
        header: factoryStockText("factory-stock.date"),
        value: (row) => formatDisplayDate(new Date(row.date + "T00:00:00")),
      },
      { header: factoryStockText("factory-stock.qty"), value: (row) => row.qty, type: "number" },
      amountColumn(factoryStockText("factory-stock.weightKg"), (row) => row.totalWeight),
    ],
    footer: [
      factoryStockText("factory-stock.total2"),
      data.pressed.reduce((sum, row) => sum + row.qty, 0),
      toCents(data.pressed.reduce((sum, row) => sum + row.totalWeight, 0)),
    ],
  };
  const sales: RowsExportSheet<SaleEntry> = {
    name: "Sales",
    rows: data.sales,
    columns: [
      {
        header: factoryStockText("factory-stock.date"),
        value: (row) => formatDisplayDate(new Date(row.orderDate + "T00:00:00")),
      },
      { header: factoryStockText("factory-stock.customer"), value: (row) => row.customerName },
      { header: factoryStockText("factory-stock.invoice"), value: (row) => row.invoiceNumber },
      { header: factoryStockText("factory-stock.qty"), value: (row) => row.qty, type: "number" },
      amountColumn(factoryStockText("factory-stock.priceBale2"), (row) => parseFloat(row.pricePerBale)),
      amountColumn(factoryStockText("factory-stock.total2"), (row) => parseFloat(row.total)),
    ],
    footer: [
      factoryStockText("factory-stock.total2"),
      null,
      null,
      data.sales.reduce((sum, row) => sum + row.qty, 0),
      null,
      toCents(data.sales.reduce((sum, row) => sum + parseFloat(row.total), 0)),
    ],
  };
  const loaded: RowsExportSheet<LoadedEntry> = {
    name: "Loaded (On The Way)",
    rows: data.loaded,
    columns: [
      { header: factoryStockText("factory-stock.invoice"), value: (row) => row.invoiceNumber },
      { header: factoryStockText("factory-stock.customer"), value: (row) => row.customerName },
      { header: factoryStockText("factory-stock.container"), value: (row) => row.containerNumber || "—" },
      { header: factoryStockText("factory-stock.qty"), value: (row) => row.qty, type: "number" },
      amountColumn(factoryStockText("factory-stock.total2"), (row) => parseFloat(row.total)),
    ],
    footer: [
      factoryStockText("factory-stock.total2"),
      null,
      null,
      data.loaded.reduce((sum, row) => sum + row.qty, 0),
      toCents(data.loaded.reduce((sum, row) => sum + parseFloat(row.total), 0)),
    ],
  };
  return [pressed, sales, loaded];
}

export default function FactoryStockItemDetail() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { formatDisplayDate } = useDateFormat();
  const [, factoryParams] = useRoute("/factory/stock-query/:id");
  const [, navigate] = useLocation();

  const productId = factoryParams?.id ? parseInt(factoryParams.id) : null;

  const handleBack = () => navigate("/factory/stock-query");
  useEscapeBack(handleBack);

  const { data, isLoading, error } = useQuery<BaleProductDetail>({
    queryKey: ["/api/factory/bale-product-detail", productId],
    queryFn: async () => {
      const res = await fetch(`/api/factory/bale-product-detail/${productId}`, { credentials: "include" });
      if (!res.ok) throw new Error((await res.json()).message || t("factory-stock.failedToFetchProduct"));
      return res.json();
    },
    enabled: !!productId,
  });

  if (!productId) {
    return (
      <div className="p-4 sm:p-6 space-y-4">
        <Button variant="ghost" onClick={handleBack} className="gap-2">
          <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" /> {t("factory-stock.back")}
        </Button>
        <Card>
          <CardContent className="p-6 text-center text-muted-foreground">
            {t("factory-stock.productNotFound")}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" onClick={handleBack} data-testid="button-back" className="gap-2">
          <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
          <span className="hidden sm:inline">{t("factory-stock.backToStockQuery")}</span>
          <span className="sm:hidden">{t("factory-stock.back")}</span>
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-40" />
        </div>
      ) : (
        <div>
          <PageHeader title={data?.product.name ?? t("factory-stock.loading")}>
            <RowsExportMenu
              title={t("factory-stock.stockDetail", { name: String(data?.product.name ?? t("factory-stock.product")) })}
              sheetName={t("factory-stock.currentStock")}
              rows={data?.currentStock?.locations ?? []}
              columns={[
                { header: t("factory-stock.location"), value: (loc) => loc.locationName },
                { header: t("factory-stock.bales2"), value: (loc) => loc.qty, type: "number" },
                { header: t("factory-stock.weightKg"), value: (loc) => toCents(loc.totalWeight), type: "number" },
              ]}
              footer={
                data?.currentStock
                  ? [
                      factoryStockText("factory-stock.total2"),
                      data.currentStock.totalQty,
                      toCents(data.currentStock.totalWeight),
                    ]
                  : undefined
              }
              extraSheets={detailExportSheets(data, formatDisplayDate)}
              resource="factory.bales"
            />
          </PageHeader>
          {data?.product.articleCode && <p className="text-sm text-muted-foreground">{data.product.articleCode}</p>}
        </div>
      )}

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-56 w-full" />
        </div>
      ) : error ? (
        <Card>
          <CardContent className="p-6 text-center text-muted-foreground">
            {t("factory-stock.failedToLoadProduct")}
          </CardContent>
        </Card>
      ) : !data ? null : (
        <FactoryStockItemCurrentStockCardSection data={data} formatDisplayDate={formatDisplayDate} />
      )}
    </div>
  );
}

/** Pressed / Printed entries: Date, Qty and Weight rules; the footer keeps every entry. */
function FactoryStockItemPressedCard({
  data,
  formatDisplayDate,
}: {
  data: BaleProductDetail;
  formatDisplayDate: (date: Date) => string;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const pressed = useFactoryDetailRules(data.pressed, factoryPressedColumns, data.product.id, "pressed");
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Printer className="h-4 w-4" />
          {t("factory-stock.pressedPrinted")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {data.pressed.length === 0 ? (
          <EmptyState title={t("factory-stock.noStockEntriesYet")} className="min-h-0 py-6 sm:py-6" />
        ) : (
          <div className="table-responsive">
            {pressed.controls}
            <DataTable
              stickyFooter
              footerWhenEmpty
              columns={[
                {
                  id: "date",
                  header: t("factory-stock.date"),
                  className: "text-sm",
                  cell: ({ row }) => formatDisplayDate(new Date(row.date + "T00:00:00")),
                  footer: factoryStockText("factory-stock.total2"),
                },
                {
                  id: "qty",
                  header: t("factory-stock.qty"),
                  numeric: true,
                  className: "font-mono text-sm",
                  cell: ({ row }) => row.qty,
                  footer: data.pressed.reduce((s, r) => s + r.qty, 0),
                  footerClassName: "font-mono",
                },
                {
                  id: "weightKg",
                  header: t("factory-stock.weightKg"),
                  numeric: true,
                  className: "font-mono text-sm",
                  cell: ({ row }) => formatNumber(row.totalWeight),
                  footer: formatNumber(data.pressed.reduce((s, r) => s + r.totalWeight, 0)),
                  footerClassName: "font-mono",
                },
              ]}
              rows={pressed.filteredRows.map((row) => {
                const i = data.pressed.indexOf(row);
                return { row, i };
              })}
              rowKey={({ i }) => i}
              emptyMessage={pressed.noMatches ? t("factory-stock.noRowsMatchThe") : undefined}
              rowProps={({ i }) => ({ "data-testid": `row-pressed-${i}` })}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function FactoryStockItemCurrentStockCardSection({
  data,
  formatDisplayDate,
}: {
  data: BaleProductDetail;
  formatDisplayDate: ReturnType<typeof useDateFormat>["formatDisplayDate"];
}) {
  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Box 0: Current Stock */}
      <FactoryStockItemCurrentStockCard data={data} />

      {/* Box 1: Pressed / Printed */}
      <FactoryStockItemPressedCard data={data} formatDisplayDate={formatDisplayDate} />

      {/* Box 2: Sales */}
      <FactoryStockItemSalesCard data={data} formatDisplayDate={formatDisplayDate} />

      {/* Box 3: Loaded in Containers / OTW */}
      <FactoryStockItemLoadingCard data={data} />
    </div>
  );
}
