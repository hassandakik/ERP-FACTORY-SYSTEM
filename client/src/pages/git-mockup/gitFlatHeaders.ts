import { parseHeaderOperand, type HeaderKind } from "@shared/columnHeaderConditions";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import { parseNum } from "./helpers";
import { gitDetailCompany } from "./gitReportScope";
import type { EnrichedContainerApi } from "./types";

export const gitFlatFields = [
  "container",
  "company",
  "eta",
  "truck",
  "location",
  "border",
  "maxOffload",
  "docs",
  "transporter",
  "agent",
  "notes",
] as const;
type Field = (typeof gitFlatFields)[number];

export const gitFlatLabels: Readonly<Record<Field, string>> = {
  container: "Container #",
  company: "Company",
  eta: "ETA",
  truck: "Truck #",
  location: "Location",
  border: "Border Date",
  maxOffload: "Max Offload",
  docs: "Docs Rcvd",
  transporter: "Transporter",
  agent: "Agent",
  notes: "Notes",
};

export const gitFlatKinds: Readonly<Record<Field, HeaderKind>> = {
  container: "text",
  company: "text",
  eta: "date",
  truck: "text",
  location: "text",
  border: "date",
  maxOffload: "date",
  docs: "text",
  transporter: "text",
  agent: "text",
  notes: "text",
};

function date(value: string | null) {
  return value && parseHeaderOperand("date", value) !== null ? value : null;
}

export const gitFlatValues: ColumnValues<EnrichedContainerApi, Field> = {
  container: (row) => row.containerNumber || null,
  company: (row) => gitDetailCompany(row).name || null,
  eta: (row) => date(row.eta),
  truck: (row) => row.numberPlate || null,
  location: (row) => row.trackingLocation || null,
  border: (row) => date(row.borderDate),
  maxOffload: (row) => date(row.maxOffloadDate),
  docs: (row) => (row.docReceived ? "Yes" : "No"),
  transporter: (row) => row.transporter || null,
  agent: (row) => row.agent || null,
  notes: (row) => row.trackingDescription || null,
};

export function gitDetailTotals(rows: readonly EnrichedContainerApi[]) {
  return rows.reduce(
    (total, row) => {
      total.amount += parseNum(row.grandTotal);
      total.fee += parseNum(row.transportFee);
      total.duty += parseNum(row.dutyFee);
      return total;
    },
    { amount: 0, fee: 0, duty: 0 }
  );
}
