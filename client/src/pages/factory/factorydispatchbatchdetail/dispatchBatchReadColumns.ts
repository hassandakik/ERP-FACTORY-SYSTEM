import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { FactoryDispatchBatchDetailView } from "./FactoryDispatchBatchDetailModel";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";
type Progress = FactoryDispatchBatchDetailView["progress"][number];
type Ride = FactoryDispatchBatchDetailView["rides"][number];

const numeric = (value: string | number) => {
  if (value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? String(parsed) : null;
};

export const batchProgressColumns = defineLoadedTableColumns(
  ["article", "target", "scanned", "remaining"] as const,
  labelSet(
    {
      article: "factory-loading.article",
      target: "factory-loading.target",
      scanned: "factory-loading.scanned",
      remaining: "factory-loading.rem",
    },
    factoryLoadingText
  ),
  { article: "text", target: "number", scanned: "number", remaining: "number" },
  {
    article: (row: Progress) => row.articleCode || null,
    target: (row: Progress) => numeric(row.proformaQty),
    scanned: (row: Progress) => numeric(row.scannedQty),
    remaining: (row: Progress) => numeric(row.remaining),
  }
);

export const closedBatchRideColumns = defineLoadedTableColumns(
  ["number", "truck", "bales", "weight", "status"] as const,
  labelSet(
    {
      number: "factory-loading.text",
      truck: "factory-loading.truck",
      bales: "factory-loading.bales3",
      weight: "factory-loading.weight",
      status: "factory-loading.status",
    },
    factoryLoadingText
  ),
  { number: "number", truck: "text", bales: "number", weight: "number", status: "text" },
  {
    number: (row: Ride) => numeric(row.rideNumber),
    truck: (row: Ride) => row.truckPlate || null,
    bales: (row: Ride) => numeric(row.baleCount),
    weight: (row: Ride) => numeric(row.totalWeightKg),
    status: (row: Ride) => row.status || null,
  }
);
