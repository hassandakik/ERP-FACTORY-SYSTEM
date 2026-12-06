import { parseHeaderOperand, type HeaderKind } from "@shared/columnHeaderConditions";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import { parseNum } from "./helpers";
import type { CompanyViewMode, EnrichedContainerApi, GitContainersResponse } from "./types";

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
};

function date(value: string | null) {
  return value && parseHeaderOperand("date", value) !== null ? value : null;
}

export const gitFlatValues: ColumnValues<EnrichedContainerApi, Field> = {
  container: (row) => row.containerNumber || null,
  company: (row) => row.companyName || null,
  eta: (row) => date(row.eta),
  truck: (row) => row.numberPlate || null,
  location: (row) => row.trackingLocation || null,
  border: (row) => date(row.borderDate),
  maxOffload: (row) => date(row.maxOffloadDate),
  docs: (row) => (row.docReceived ? "Yes" : "No"),
  transporter: (row) => row.transporter || null,
  agent: (row) => row.agent || null,
};

// A linked physical container can belong to the source company but be authorized in the
// selected destination company. Trust the server's report scope, not individual row owner IDs.
export function isCompleteGitDetail(
  data: GitContainersResponse & { hasMore?: boolean },
  mode: CompanyViewMode,
  activeCompanyId: number
): boolean {
  if (data.hasMore || !Array.isArray(data.containers) || data.containers.length !== data.total) return false;
  return mode === "all" ? data.mode === "all" : data.mode === "single" && data.companyId === activeCompanyId;
}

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
