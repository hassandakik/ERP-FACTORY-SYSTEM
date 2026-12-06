import { createColumnHeaderContract } from "./columnHeaderFilters";

export const trackingColumnFields = ["container", "supplier", "truck", "location"] as const;
export type TrackingColumnField = (typeof trackingColumnFields)[number];
export const trackingColumnContract = createColumnHeaderContract(trackingColumnFields);
export const trackingColumnLabels: Record<TrackingColumnField, string> = {
  container: "Container #",
  supplier: "Supplier",
  truck: "Truck #",
  location: "Location",
};
export type TrackingColumnRow = {
  containerNumber: string;
  supplierCode?: string | null;
  numberPlate?: string | null;
  trackingLocation?: string | null;
};
export const trackingColumnValues: Record<TrackingColumnField, (row: TrackingColumnRow) => string | null> = {
  container: (row) => row.containerNumber || null,
  supplier: (row) => row.supplierCode || null,
  truck: (row) => row.numberPlate || null,
  location: (row) => row.trackingLocation || null,
};
