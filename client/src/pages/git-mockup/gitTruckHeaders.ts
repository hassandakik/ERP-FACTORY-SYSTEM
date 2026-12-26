import type { ColumnValues } from "@shared/loadedColumnHeaders";
import type { HeaderKind } from "@shared/columnHeaderConditions";
import type { EnrichedContainerApi } from "./types";
import { gitMockupText } from "@/i18n/catalog/git-mockup";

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
  get container() {
    return gitMockupText("git-mockup.container2");
  },
  get supplier() {
    return gitMockupText("git-mockup.supplier");
  },
  get plate() {
    return gitMockupText("git-mockup.numberPlate");
  },
  get location() {
    return gitMockupText("git-mockup.location2");
  },
  get agent() {
    return gitMockupText("git-mockup.agent");
  },
  get transporter() {
    return gitMockupText("git-mockup.transporter");
  },
  get status() {
    return gitMockupText("git-mockup.status");
  },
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
