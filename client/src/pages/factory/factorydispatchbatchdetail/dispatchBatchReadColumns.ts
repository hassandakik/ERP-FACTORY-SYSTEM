import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { FactoryDispatchBatchDetailView } from "./FactoryDispatchBatchDetailModel";
type Progress = FactoryDispatchBatchDetailView["progress"][number];
type Ride = FactoryDispatchBatchDetailView["rides"][number];

const numeric = (value: string | number) => {
  if (value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? String(parsed) : null;
};

export const batchProgressColumns = defineLoadedTableColumns(
  ["article", "target", "scanned", "remaining"] as const,
  { article: "Article", target: "Target", scanned: "Scanned", remaining: "Rem." },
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
  { number: "#", truck: "Truck", bales: "Bales", weight: "Weight", status: "Status" },
  { number: "number", truck: "text", bales: "number", weight: "number", status: "text" },
  {
    number: (row: Ride) => numeric(row.rideNumber),
    truck: (row: Ride) => row.truckPlate || null,
    bales: (row: Ride) => numeric(row.baleCount),
    weight: (row: Ride) => numeric(row.totalWeightKg),
    status: (row: Ride) => row.status || null,
  }
);
