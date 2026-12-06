import type { ColumnValues } from "@shared/loadedColumnHeaders";
import type { HeaderKind } from "@shared/columnHeaderConditions";
import type { EnrichedContainerApi } from "./types";

export const truckHeaderFields = [
  "container",
  "supplier",
  "plate",
  "location",
  "agent",
  "transporter",
  "status",
] as const;
type Field = (typeof truckHeaderFields)[number];

export const truckHeaderLabels: Record<Field, string> = {
  container: "Container #",
  supplier: "Supplier",
  plate: "Number Plate",
  location: "Location",
  agent: "Agent",
  transporter: "Transporter",
  status: "Status",
};
export const truckHeaderKinds: Record<Field, HeaderKind> = {
  container: "text",
  supplier: "text",
  plate: "text",
  location: "text",
  agent: "text",
  transporter: "text",
  status: "text",
};

const text = (value: string | null) => value?.trim() || null;

export const truckSuppliedBy = (row: EnrichedContainerApi) => text(row.supplierCode) ?? text(row.supplierName);
export const truckHeaderValues: ColumnValues<EnrichedContainerApi, Field> = {
  container: (r) => text(r.containerNumber),
  supplier: truckSuppliedBy,
  plate: (r) => text(r.numberPlate),
  location: (r) => text(r.trackingLocation),
  agent: (r) => text(r.agent),
  transporter: (r) => text(r.transporter),
  status: (r) => text(r.status),
};
