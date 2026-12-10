import { parseHeaderOperand } from "./columnHeaderConditions";
import { createColumnHeaderContract } from "./columnHeaderFilters";

export const trackingColumnFields = ["container", "supplier", "eta", "truck", "location", "company", "shop", "border", "maxOffload", "delay", "docs", "docsSent", "transporter", "agent", "notes", "blDocs"] as const;
export type TrackingColumnField = (typeof trackingColumnFields)[number];
export const trackingColumnKinds = {
  container: "text",
  supplier: "text",
  eta: "date",
  truck: "text",
  location: "text",
  company: "text",
  shop: "text",
  border: "date",
  maxOffload: "date",
  delay: "number",
  docs: "text",
  docsSent: "date",
  transporter: "text",
  agent: "text",
  notes: "text",
  blDocs: "text",
} as const;
export const trackingColumnContract = createColumnHeaderContract(trackingColumnFields, trackingColumnKinds, true);
export const trackingColumnLabels: Record<TrackingColumnField, string> = {
  container: "Container #",
  supplier: "Supplier",
  eta: "ETA DAS",
  truck: "Truck #",
  location: "Location",
  company: "Company",
  shop: "Shop Name",
  border: "Border Date",
  maxOffload: "Max Offload",
  delay: "Delayed",
  docs: "Docs",
  docsSent: "Docs Sent",
  transporter: "Transporter",
  agent: "Agent",
  notes: "Notes",
  blDocs: "BL Docs",
};
export type TrackingColumnRow = {
  containerNumber: string;
  supplierCode?: string | null;
  eta?: string | null;
  numberPlate?: string | null;
  trackingLocation?: string | null;
  companyName?: string | null;
  shopName?: string | null;
  borderDate?: string | null;
  maxOffloadDate?: string | null;
  daysDelayed?: number | null;
  docReceived?: boolean | null;
  docsSentDate?: string | null;
  transporter?: string | null;
  agent?: string | null;
  trackingDescription?: string | null;
  blDocs?: string | null;
};
function dateValue(value: string | null | undefined): string | null {
  return value && parseHeaderOperand("date", value) !== null ? value : null;
}
export const trackingColumnValues: Record<TrackingColumnField, (row: TrackingColumnRow) => string | null> = {
  container: (row) => row.containerNumber || null,
  supplier: (row) => row.supplierCode || null,
  // The backend stores ETA as a PostgreSQL DATE, not a timezone-dependent instant.
  eta: (row) => (row.eta && parseHeaderOperand("date", row.eta) !== null ? row.eta : null),
  truck: (row) => row.numberPlate || null,
  location: (row) => row.trackingLocation || null,
  company: (row) => row.companyName || null,
  shop: (row) => row.shopName || null,
  border: (row) => dateValue(row.borderDate),
  maxOffload: (row) => dateValue(row.maxOffloadDate),
  delay: (row) => row.daysDelayed != null && row.daysDelayed > 0 ? String(row.daysDelayed) : null,
  docs: (row) => row.docReceived ? "Yes" : "No",
  docsSent: (row) => dateValue(row.docsSentDate),
  transporter: (row) => row.transporter || null,
  agent: (row) => row.agent || null,
  notes: (row) => row.trackingDescription || null,
  blDocs: (row) => row.blDocs || null,
};
