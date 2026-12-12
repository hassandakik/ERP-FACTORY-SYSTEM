import { parseHeaderOperand } from "./columnHeaderConditions";
import { createColumnHeaderContract } from "./columnHeaderFilters";

export const trackingColumnFields = [
  "container",
  "supplier",
  "company",
  "shopName",
  "eta",
  "cost",
  "freight",
  "truck",
  "location",
  "borderDate",
  "maxOffload",
  "delayed",
  "docs",
  "docsSent",
  "transporter",
  "transportFee",
  "agent",
  "dutyFee",
  "notes",
  "blDocs",
] as const;
export type TrackingColumnField = (typeof trackingColumnFields)[number];
export const trackingColumnKinds = {
  container: "text",
  supplier: "text",
  company: "text",
  shopName: "text",
  eta: "date",
  cost: "number",
  freight: "number",
  truck: "text",
  location: "text",
  borderDate: "date",
  maxOffload: "date",
  delayed: "number",
  docs: "text",
  docsSent: "date",
  transporter: "text",
  transportFee: "number",
  agent: "text",
  dutyFee: "number",
  notes: "text",
  blDocs: "text",
} as const;
export const trackingColumnContract = createColumnHeaderContract(trackingColumnFields, trackingColumnKinds);
export const trackingColumnLabels: Record<TrackingColumnField, string> = {
  container: "Container #",
  supplier: "Supplier",
  company: "Company",
  shopName: "Shop Name",
  eta: "ETA DAS",
  cost: "Cost ($)",
  freight: "Freight",
  truck: "Truck #",
  location: "Location",
  borderDate: "Border Date",
  maxOffload: "Max Offload",
  delayed: "Delayed",
  docs: "Docs",
  docsSent: "Docs Sent",
  transporter: "Transporter",
  transportFee: "Trans. Fee",
  agent: "Agent",
  dutyFee: "Duty ($)",
  notes: "Notes",
  blDocs: "BL Docs",
};

// Keep the existing restricted quick-export projection separate from filter coverage.
export const trackingQuickExportFields: readonly TrackingColumnField[] = ["container", "supplier", "eta", "truck", "location"];

export type TrackingColumnRow = {
  containerNumber: string;
  supplierCode?: string | null;
  companyName?: string | null;
  shopName?: string | null;
  eta?: string | null;
  grandTotal?: string | null;
  poFreight?: string | null;
  numberPlate?: string | null;
  trackingLocation?: string | null;
  borderDate?: string | null;
  maxOffloadDate?: string | null;
  daysDelayed?: number | null;
  docReceived?: boolean | null;
  docsSentDate?: string | null;
  transporter?: string | null;
  transportFee?: string | null;
  agent?: string | null;
  dutyFee?: string | null;
  trackingDescription?: string | null;
  blDocs?: string | null;
};

function dateValue(value?: string | null): string | null {
  return value && parseHeaderOperand("date", value) !== null ? value : null;
}

function numberValue(value?: string | number | null, positiveOnly = false): string | null {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const parsed = parseHeaderOperand("number", String(value));
  return typeof parsed === "number" && (!positiveOnly || parsed > 0) ? String(parsed) : null;
}

export const trackingColumnValues: Record<TrackingColumnField, (row: TrackingColumnRow) => string | null> = {
  container: (row) => row.containerNumber || null,
  supplier: (row) => row.supplierCode || null,
  company: (row) => row.companyName || null,
  shopName: (row) => row.shopName || null,
  eta: (row) => dateValue(row.eta),
  cost: (row) => numberValue(row.grandTotal),
  freight: (row) => numberValue(row.poFreight, true),
  truck: (row) => row.numberPlate || null,
  location: (row) => row.trackingLocation || null,
  borderDate: (row) => dateValue(row.borderDate),
  maxOffload: (row) => dateValue(row.maxOffloadDate),
  delayed: (row) => numberValue(row.daysDelayed, true),
  docs: (row) => row.docReceived ? "Received" : "Missing",
  docsSent: (row) => dateValue(row.docsSentDate),
  transporter: (row) => row.transporter || null,
  transportFee: (row) => numberValue(row.transportFee),
  agent: (row) => row.agent || null,
  dutyFee: (row) => numberValue(row.dutyFee),
  notes: (row) => row.trackingDescription || null,
  blDocs: (row) => row.blDocs || null,
};
