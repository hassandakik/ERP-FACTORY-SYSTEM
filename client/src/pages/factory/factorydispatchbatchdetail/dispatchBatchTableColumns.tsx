import type { DataTableColumn } from "@/components/ui/data-table";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";
import { formatCount, formatNumber } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";
import type { FactoryDispatchBatchDetailView } from "./FactoryDispatchBatchDetailModel";

type Progress = FactoryDispatchBatchDetailView["progress"][number];
type Ride = FactoryDispatchBatchDetailView["rides"][number];

/** Target, scanned and remaining bales per article of the linked proforma. */
export function progressTableColumns(): DataTableColumn<Progress>[] {
  return [
    {
      id: "article",
      header: factoryLoadingText("factory-loading.article"),
      phone: "title",
      className: "font-mono",
      cell: (p) => p.articleCode,
    },
    {
      id: "target",
      header: factoryLoadingText("factory-loading.target"),
      numeric: true,
      cell: (p) => p.proformaQty,
      total: (rows) => formatCount(sumRows(rows, (p) => p.proformaQty)),
    },
    {
      id: "scanned",
      header: factoryLoadingText("factory-loading.scanned"),
      numeric: true,
      cell: (p) => (
        <span className={p.scannedQty > p.proformaQty ? "text-warning-soft-foreground font-medium" : ""}>
          {p.scannedQty}
        </span>
      ),
      total: (rows) => formatCount(sumRows(rows, (p) => p.scannedQty)),
    },
    {
      id: "remaining",
      header: factoryLoadingText("factory-loading.rem"),
      numeric: true,
      cell: (p) => (
        <span
          className={
            p.remaining < 0 ? "text-warning-soft-foreground" : p.remaining === 0 ? "text-success-soft-foreground" : ""
          }
        >
          {p.remaining}
        </span>
      ),
      total: (rows) => formatCount(sumRows(rows, (p) => p.remaining)),
    },
  ];
}

/** Bales, weight and amount of a truck ride. */
export function rideFigureColumns(): DataTableColumn<Ride>[] {
  return [
    {
      id: "bales",
      header: factoryLoadingText("factory-loading.bales3"),
      numeric: true,
      cell: (ride) => formatCount(ride.baleCount),
      total: (rows) => formatCount(sumRows(rows, (ride) => ride.baleCount)),
    },
    {
      id: "weight",
      header: factoryLoadingText("factory-loading.weight"),
      numeric: true,
      cell: (ride) => formatNumber(ride.totalWeightKg),
      total: (rows) => formatNumber(sumRows(rows, (ride) => ride.totalWeightKg)),
    },
    {
      id: "amount",
      header: factoryLoadingText("factory-loading.amount"),
      numeric: true,
      cell: (ride) => formatNumber(ride.totalAmount),
      total: (rows) => formatNumber(sumRows(rows, (ride) => ride.totalAmount)),
    },
  ];
}
