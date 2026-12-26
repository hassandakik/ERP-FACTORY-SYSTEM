import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { FACTORY_DISPATCH_TRIP_STATUS_LABELS } from "@shared/factoryStatusPresentation";
import type { DispatchTrip } from "./FactoryLoadingDispatchTripEditor";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";

function localDay(value: string): string | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const quantity = (value: number | string | undefined) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? String(parsed) : null;
};

/**
 * Truck trips of one loading: the complete, uncapped order-scoped dispatch list.
 * Operator and driver names are people and are not offered; there is no money here.
 */
export const dispatchTripColumns = defineLoadedTableColumns(
  ["trip", "truck", "created", "bales", "weight", "status"] as const,
  labelSet(
    {
      trip: "factory-loading.trip",
      truck: "factory-loading.truck",
      created: "factory-loading.created",
      bales: "factory-loading.scannedBales",
      weight: "factory-loading.weightKg",
      status: "factory-loading.status",
    },
    factoryLoadingText
  ),
  { trip: "text", truck: "text", created: "date", bales: "number", weight: "number", status: "text" },
  {
    trip: (trip: DispatchTrip) =>
      factoryLoadingText("factory-loading.trip2", {
        dispatchNumber: String(String(trip.dispatchNumber).padStart(3, "0")),
      }),
    truck: (trip: DispatchTrip) => trip.truckPlate || null,
    created: (trip: DispatchTrip) => localDay(trip.createdAt),
    bales: (trip: DispatchTrip) => quantity(trip.scannedBales),
    weight: (trip: DispatchTrip) => quantity(trip.scannedWeightKg),
    status: (trip: DispatchTrip) => FACTORY_DISPATCH_TRIP_STATUS_LABELS[trip.status] ?? trip.status,
  }
);
