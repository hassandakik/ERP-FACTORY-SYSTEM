import { useQuery } from "@tanstack/react-query";
import { factoryPressedColumns, useFactoryDetailRules } from "./factoryStockItemColumnHeaders";
import { RowsExportMenu, type RowsExportSheet } from "@/components/export/RowsExportMenu";
import { EmptyState } from "@/components/ui/page-state";
import { useRoute, useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowLeft, Printer } from "lucide-react";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { Skeleton } from "@/components/ui/skeleton";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { PageHeader } from "@/components/PageHeader";
import {
  FactoryStockItemCurrentStockCard,
  fmt,
  type PressedEntry,
  type SaleEntry,
  type LoadedEntry,
  type BaleProductDetail,
} from "./FactoryStockItemCurrentStockCard";
import { FactoryStockItemSalesCard } from "./FactoryStockItemSalesCard";
import { FactoryStockItemLoadingCard } from "./FactoryStockItemLoadingCard";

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
      { header: "Date", value: (row) => formatDisplayDate(new Date(row.date + "T00:00:00")) },
      { header: "Qty", value: (row) => row.qty, type: "number" },
      { header: "Weight (kg)", value: (row) => fmt(row.totalWeight), type: "number" },
    ],
    footer: [
      "Total",
      data.pressed.reduce((sum, row) => sum + row.qty, 0),
      fmt(data.pressed.reduce((sum, row) => sum + row.totalWeight, 0)),
    ],
  };
  const sales: RowsExportSheet<SaleEntry> = {
    name: "Sales",
    rows: data.sales,
    columns: [
      { header: "Date", value: (row) => formatDisplayDate(new Date(row.orderDate + "T00:00:00")) },
      { header: "Customer", value: (row) => row.customerName },
      { header: "Invoice", value: (row) => row.invoiceNumber },
      { header: "Qty", value: (row) => row.qty, type: "number" },
      { header: "Price/Bale", value: (row) => fmt(parseFloat(row.pricePerBale)), type: "number" },
      { header: "Total", value: (row) => fmt(parseFloat(row.total)), type: "number" },
    ],
    footer: [
      "Total",
      null,
      null,
      data.sales.reduce((sum, row) => sum + row.qty, 0),
      null,
      fmt(data.sales.reduce((sum, row) => sum + parseFloat(row.total), 0)),
    ],
  };
  const loaded: RowsExportSheet<LoadedEntry> = {
    name: "Loaded (On The Way)",
    rows: data.loaded,
    columns: [
      { header: "Invoice", value: (row) => row.invoiceNumber },
      { header: "Customer", value: (row) => row.customerName },
      { header: "Container", value: (row) => row.containerNumber || "—" },
      { header: "Qty", value: (row) => row.qty, type: "number" },
      { header: "Total", value: (row) => fmt(parseFloat(row.total)), type: "number" },
    ],
    footer: [
      "Total",
      null,
      null,
      data.loaded.reduce((sum, row) => sum + row.qty, 0),
      fmt(data.loaded.reduce((sum, row) => sum + parseFloat(row.total), 0)),
    ],
  };
  return [pressed, sales, loaded];
}

export default function FactoryStockItemDetail() {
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
      if (!res.ok) throw new Error((await res.json()).message || "Failed to fetch product detail");
      return res.json();
    },
    enabled: !!productId,
  });

  if (!productId) {
    return (
      <div className="p-4 sm:p-6 space-y-4">
        <Button variant="ghost" onClick={handleBack} className="gap-2">
          <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" /> Back
        </Button>
        <Card>
          <CardContent className="p-6 text-center text-muted-foreground">Product not found</CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" onClick={handleBack} data-testid="button-back" className="gap-2">
          <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
          <span className="hidden sm:inline">Back to Stock Query</span>
          <span className="sm:hidden">Back</span>
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-40" />
        </div>
      ) : (
        <div>
          <PageHeader title={data?.product.name ?? "Loading..."}>
            <RowsExportMenu
              title={`${data?.product.name ?? "Product"} Stock Detail`}
              sheetName="Current Stock"
              rows={data?.currentStock?.locations ?? []}
              columns={[
                { header: "Location", value: (loc) => loc.locationName },
                { header: "Bales", value: (loc) => loc.qty, type: "number" },
                { header: "Weight (kg)", value: (loc) => fmt(loc.totalWeight), type: "number" },
              ]}
              footer={
                data?.currentStock
                  ? ["Total", data.currentStock.totalQty, fmt(data.currentStock.totalWeight)]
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
          <CardContent className="p-6 text-center text-muted-foreground">Failed to load product details.</CardContent>
        </Card>
      ) : !data ? null : (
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
  const pressed = useFactoryDetailRules(data.pressed, factoryPressedColumns, data.product.id, "pressed");
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Printer className="h-4 w-4" />
          Pressed / Printed
        </CardTitle>
      </CardHeader>
      <CardContent>
        {data.pressed.length === 0 ? (
          <EmptyState title="No stock entries yet" className="min-h-0 py-6 sm:py-6" />
        ) : (
          <div className="table-responsive">
            {pressed.controls}
            <Table mobileLayout="cards">
              <TableHeader className="sticky top-0 z-30 bg-background">
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-end">Qty</TableHead>
                  <TableHead className="text-end">Weight (kg)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pressed.noMatches && (
                  <TableRow>
                    <TableCell colSpan={3} className="py-6 text-center text-sm text-muted-foreground">
                      No rows match the column filters
                    </TableCell>
                  </TableRow>
                )}
                {pressed.filteredRows.map((row) => {
                  const i = data.pressed.indexOf(row);
                  return (
                    <TableRow key={i} data-testid={`row-pressed-${i}`}>
                      <TableCell className="text-sm">{formatDisplayDate(new Date(row.date + "T00:00:00"))}</TableCell>
                      <TableCell className="text-end font-mono text-sm">{row.qty}</TableCell>
                      <TableCell className="text-end font-mono text-sm">{fmt(row.totalWeight)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
              <TableFooter className="sticky bottom-0 z-20 bg-background">
                <TableRow className="font-semibold text-sm">
                  <TableCell>Total</TableCell>
                  <TableCell className="text-end font-mono">{data.pressed.reduce((s, r) => s + r.qty, 0)}</TableCell>
                  <TableCell className="text-end font-mono">
                    {fmt(data.pressed.reduce((s, r) => s + r.totalWeight, 0))}
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
