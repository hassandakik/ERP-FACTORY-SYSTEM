import type { ReactNode } from "react";
import { StatusBadge } from "@/components/StatusBadge";
import { ViewUsd } from "@/components/ViewUsd";
import type { DataTableColumn, DataTableColumnInput } from "@/components/ui/data-table";
import { factoryStockText } from "@/i18n/catalog/factory-stock";
import { formatCount, formatQuantity } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";
import type { RefSacSaleRow, RefSacStockRow } from "@shared/factoryRefSacReportMath";

/** A right-aligned figure column with its total. Reversed sales show, but do not count. */
function figureColumn<Row extends object>(
  id: string,
  header: string,
  read: (row: Row) => number | string | null,
  show: (value: number | string | null) => ReactNode,
  className?: string
): DataTableColumn<Row> {
  const reversed = (row: Row) => "status" in row && row.status === "VOIDED";
  const counted = (row: Row) => (reversed(row) ? 0 : read(row));
  const total = (rows: readonly Row[]) => show(sumRows(rows, counted));
  return { id, header, cell: (row) => show(read(row)), total, className, numeric: true };
}

const showCount = (value: number | string | null) => formatCount(value);

const showKg = (value: number | string | null) => formatQuantity(value, 3, 3);

const showUsd = (value: number | string | null) => <ViewUsd value={value} />;

export function stockReportColumns(priceVisible: boolean): DataTableColumnInput<RefSacStockRow>[] {
  return [
    { id: "location", header: factoryStockText("factory-stock.location"), cell: (row) => row.locationName },
    {
      id: "product",
      header: factoryStockText("factory-stock.product"),
      className: "font-medium",
      phone: "title",
      cell: (row) => (
        <>
          {row.productName}
          <span className="block text-xs text-muted-foreground">{row.articleCode}</span>
        </>
      ),
    },
    figureColumn("openMasters", factoryStockText("factory-stock.openMasters"), (row) => row.openMasterCount, showCount),
    figureColumn("remainingKg", factoryStockText("factory-stock.remainingMasterKg"), (row) => row.remainingKg, showKg),
    figureColumn("available", factoryStockText("factory-stock.availableSacks"), (row) => row.availableCount, showCount),
    figureColumn("availableKg", factoryStockText("factory-stock.availableSackKg"), (row) => row.availableKg, showKg),
    figureColumn(
      "physicalKg",
      factoryStockText("factory-stock.physicalKg"),
      (row) => row.physicalKg,
      showKg,
      "font-semibold"
    ),
    figureColumn("sold", factoryStockText("factory-stock.soldSacks"), (row) => row.soldCount, showCount),
    figureColumn("soldKg", factoryStockText("factory-stock.soldKg"), (row) => row.soldKg, showKg),
    priceVisible &&
      figureColumn(
        "sellingValue",
        factoryStockText("factory-stock.sellingValue"),
        (row) => row.availableSellingUsd,
        showUsd
      ),
  ];
}

function SaleStatusBadge({ row }: { row: RefSacSaleRow }) {
  if (row.status === "VOIDED") {
    return <StatusBadge status="cancelled" label={factoryStockText("factory-stock.reversed")} />;
  }
  if (row.status === "COMPLETED") return <StatusBadge status="completed" />;
  return <StatusBadge status="neutral" label={row.status} />;
}

function ReconciliationBadge({ row }: { row: RefSacSaleRow }) {
  if (row.reconciliation === "review") {
    return <StatusBadge status="error" label={factoryStockText("factory-stock.needsReview")} />;
  }
  if (row.reconciliation === "reversed") {
    return <StatusBadge status="cancelled" label={factoryStockText("factory-stock.reversedCleared")} />;
  }
  if (row.reconciliation === "matched") {
    return <StatusBadge status="verified" label={factoryStockText("factory-stock.matched")} />;
  }
  return null;
}

/** Money columns, only when the report shows prices. */
function salePriceColumns(): DataTableColumn<RefSacSaleRow>[] {
  return [
    figureColumn("revenue", factoryStockText("factory-stock.refSacRevenue"), (row) => row.refSacRevenueUsd, showUsd),
    figureColumn("wholeSale", factoryStockText("factory-stock.wholeSale"), (row) => row.wholeSaleUsd, showUsd),
    figureColumn("allLines", factoryStockText("factory-stock.allSaleLines"), (row) => row.wholeLineTotalUsd, showUsd),
    figureColumn("daybook", factoryStockText("factory-stock.daybook"), (row) => row.daybookUsd, showUsd),
    {
      ...figureColumn(
        "receipt",
        factoryStockText("factory-stock.receiptRevenue"),
        (row: RefSacSaleRow) => row.voucherRevenueUsd,
        showUsd
      ),
      cell: (row) => (
        <>
          <ViewUsd value={row.voucherRevenueUsd} />
          {row.receiptNumber && <span className="block text-xs text-muted-foreground">{row.receiptNumber}</span>}
        </>
      ),
    },
    {
      id: "reconciliation",
      header: factoryStockText("factory-stock.reconciliation"),
      cell: (row) => <ReconciliationBadge row={row} />,
    },
  ];
}

export function salesReportColumns(priceVisible: boolean): DataTableColumn<RefSacSaleRow>[] {
  return [
    {
      id: "sale",
      header: factoryStockText("factory-stock.saleDate"),
      className: "font-medium",
      cell: (row) => (
        <>
          {row.saleNumber}
          <span className="block text-xs text-muted-foreground">{row.date}</span>
        </>
      ),
    },
    { id: "location", header: factoryStockText("factory-stock.location"), cell: (row) => row.locationName },
    { id: "customer", header: factoryStockText("factory-stock.customer"), cell: (row) => row.customerName },
    { id: "payment", header: factoryStockText("factory-stock.payment"), cell: (row) => row.paymentType },
    { id: "status", header: factoryStockText("factory-stock.status"), cell: (row) => <SaleStatusBadge row={row} /> },
    figureColumn("sacks", factoryStockText("factory-stock.sacks"), (row) => row.sackCount, showCount),
    figureColumn("kg", "KG", (row) => row.kg, showKg),
    ...(priceVisible ? salePriceColumns() : []),
  ];
}
