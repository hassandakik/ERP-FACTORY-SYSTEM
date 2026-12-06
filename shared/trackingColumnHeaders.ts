import { parseHeaderOperand } from "./columnHeaderConditions";
import { createColumnHeaderContract } from "./columnHeaderFilters";

export const trackingColumnFields = ["container", "supplier", "eta", "truck", "location"] as const;
export type TrackingColumnField = (typeof trackingColumnFields)[number];
export const trackingColumnKinds = {
  container: "text",
  supplier: "text",
  eta: "date",
  truck: "text",
  location: "text",
} as const;
export const trackingColumnContract = createColumnHeaderContract(trackingColumnFields, trackingColumnKinds);
export const trackingColumnLabels: Record<TrackingColumnField, string> = {
  container: "Container #",
  supplier: "Supplier",
  eta: "ETA DAS",
  truck: "Truck #",
  location: "Location",
};
export type TrackingColumnRow = {
  containerNumber: string;
  supplierCode?: string | null;
  eta?: string | null;
  numberPlate?: string | null;
  trackingLocation?: string | null;
};
export const trackingColumnValues: Record<TrackingColumnField, (row: TrackingColumnRow) => string | null> = {
  container: (row) => row.containerNumber || null,
  supplier: (row) => row.supplierCode || null,
  // The backend stores ETA as a PostgreSQL DATE, not a timezone-dependent instant.
  eta: (row) => (row.eta && parseHeaderOperand("date", row.eta) !== null ? row.eta : null),
  truck: (row) => row.numberPlate || null,
  location: (row) => row.trackingLocation || null,
};
