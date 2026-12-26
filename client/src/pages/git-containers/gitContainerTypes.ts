import { gitContainersText } from "@/i18n/catalog/git-containers";
export interface EnrichedContainerRow {
  id: number;
  containerNumber: string;
  companyId: number;
  /** Active destination companies which share the parent physical tracking record. */
  linkedDestinationCompanyIds?: number[];
  companyName: string;
  shopName: string | null;
  supplierName: string | null;
  supplierCode: string | null;
  status: string;
  eta: string | null;
  grandTotal: string | null;
  numberPlate: string | null;
  trackingLocation: string | null;
  borderDate: string | null;
  transporter: string | null;
  transportFee: string | null;
  agent: string | null;
  dutyFee: string | null;
  docReceived: boolean | null;
  trackingDescription: string | null;
  blDocs: string | null;
  docsSentDate: string | null;
  freightStatus: string | null;
  trackingLink?: string | null;
  poFreight: string | null;
  // ParcelsApp auto-tracking
  trackingProvider?: string | null;
  trackingEnabled?: boolean;
  trackingAutoUpdate?: boolean;
  trackingCarrierHint?: string | null;
  trackingLastCheckedAt?: string | null;
  trackingLastStatus?: string | null;
  trackingLastLocation?: string | null;
  trackingLastEventDate?: string | null;
  trackingLastDescription?: string | null;
  trackingError?: string | null;
  trackingChangedAt?: string | null;
  trackingDetectedCarrier?: string | null;
  trackingFallbackUsed?: boolean | null;
  trackingFallbackReason?: string | null;
  trackingNextCheckAt?: string | null;
  trackingLastSkipReason?: string | null;
  maxOffloadDate: string | null;
  daysDelayed: number | null;
  docsReadyNotSent: boolean;
  isOverdue: boolean;
}

/** Editing a linked destination must write the same physical container as its parent. */
export function canEditTrackedContainer(
  container: Pick<EnrichedContainerRow, "companyId" | "linkedDestinationCompanyIds"> | null,
  sessionCompanyId: number | null,
  readOnly = false
): boolean {
  if (readOnly || !container) return false;
  if (sessionCompanyId === null) return true; // privileged all-companies view
  return (
    container.companyId === sessionCompanyId || (container.linkedDestinationCompanyIds ?? []).includes(sessionCompanyId)
  );
}

export interface GitContainersResponse {
  containers: EnrichedContainerRow[];
  mode: "single" | "all";
  companyId?: number;
  companyName?: string;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasMore: boolean;
  summary?: {
    total: number;
    atSea: number;
    atPort: number;
    leftDar: number;
    inTransit: number;
    arrived: number;
    delayed: number;
    overdue: number;
    totalCost: number;
    totalTransport: number;
    totalDuty: number;
    totalTransportDuty: number;
  };
  facets?: {
    companies: string[];
    containerNumbers: string[];
    suppliers: string[];
    transporters: string[];
    agents: string[];
    trucks: string[];
    locations: string[];
    etaDates: string[];
    hasContainersWithNoEta: boolean;
  };
}

export const OTW_COLS = [
  {
    id: "supplier",
    get label() {
      return gitContainersText("git-containers.supplier");
    },
  },
  {
    id: "company",
    get label() {
      return gitContainersText("git-containers.company");
    },
  },
  {
    id: "shopName",
    get label() {
      return gitContainersText("git-containers.shopName");
    },
  },
  { id: "eta", label: "ETA" },
  {
    id: "cost",
    get label() {
      return gitContainersText("git-containers.cost2");
    },
  },
  {
    id: "freight",
    get label() {
      return gitContainersText("git-containers.freight");
    },
  },
  {
    id: "truckNo",
    get label() {
      return gitContainersText("git-containers.truck2");
    },
  },
  {
    id: "location",
    get label() {
      return gitContainersText("git-containers.location");
    },
  },
  {
    id: "borderDate",
    get label() {
      return gitContainersText("git-containers.borderDate");
    },
  },
  {
    id: "maxOffload",
    get label() {
      return gitContainersText("git-containers.maxOffload");
    },
  },
  {
    id: "delayed",
    get label() {
      return gitContainersText("git-containers.delayed");
    },
  },
  {
    id: "docs",
    get label() {
      return gitContainersText("git-containers.docs");
    },
  },
  {
    id: "docsSent",
    get label() {
      return gitContainersText("git-containers.docsSent");
    },
  },
  {
    id: "transporter",
    get label() {
      return gitContainersText("git-containers.transporter");
    },
  },
  {
    id: "transportFee",
    get label() {
      return gitContainersText("git-containers.transportFee2");
    },
  },
  {
    id: "agent",
    get label() {
      return gitContainersText("git-containers.agent");
    },
  },
  {
    id: "dutyFee",
    get label() {
      return gitContainersText("git-containers.dutyFee2");
    },
  },
  {
    id: "notes",
    get label() {
      return gitContainersText("git-containers.notes");
    },
  },
  {
    id: "blDocs",
    get label() {
      return gitContainersText("git-containers.blDocs");
    },
  },
] as const;

/** The column title of each field that can be edited in its row. */
const TRACKING_FIELD_LABELS: Record<string, string> = {
  get shopName() {
    return gitContainersText("git-containers.shopName");
  },
  get numberPlate() {
    return gitContainersText("git-containers.truck2");
  },
  get trackingLocation() {
    return gitContainersText("git-containers.location");
  },
  get borderDate() {
    return gitContainersText("git-containers.borderDate");
  },
  get docReceived() {
    return gitContainersText("git-containers.docs");
  },
  get docsSentDate() {
    return gitContainersText("git-containers.docsSent");
  },
  get transporter() {
    return gitContainersText("git-containers.transporter");
  },
  get transportFee() {
    return gitContainersText("git-containers.transportFee2");
  },
  get agent() {
    return gitContainersText("git-containers.agent");
  },
  get dutyFee() {
    return gitContainersText("git-containers.dutyFee2");
  },
  get trackingDescription() {
    return gitContainersText("git-containers.notes");
  },
  get blDocs() {
    return gitContainersText("git-containers.blDocs");
  },
};
export const trackingFieldLabel = (field: string) => TRACKING_FIELD_LABELS[field] ?? field;

export type OtwColId = (typeof OTW_COLS)[number]["id"];

/**
 * ETA filter value for the hierarchical date picker.
 * "ALL" = no filter applied; object = custom selection of specific YYYY-MM-DD dates
 * plus an optional "include containers with no ETA" flag.
 */
export type EtaFilterValue = "ALL" | { selectedDates: string[]; includeNoEta: boolean };

export const DEFAULT_OTW_COL_VIS: Record<OtwColId, boolean> = Object.fromEntries(
  OTW_COLS.map((c) => [c.id, true])
) as Record<OtwColId, boolean>;

export const ACTIVE_STATUSES = ["OTW", "Sea", "At Port", "Left Dar", "At Border", "In Transit", "Arrived"] as const;

export function parseNum(v: string | null | undefined): number {
  if (!v) return 0;
  const n = parseFloat(String(v).replace(/,/g, ""));
  return isNaN(n) ? 0 : n;
}

export interface DrawerForm {
  eta: string;
  status: string;
  transporter: string;
  transportFee: string;
  numberPlate: string;
  trackingLocation: string;
  borderDate: string;
  agent: string;
  dutyFee: string;
  docReceived: boolean;
  docsSentDate: string;
  trackingLink?: string;
  trackingDescription: string;
  blDocs: string;
  shopName: string;
}

export function seedForm(c: EnrichedContainerRow): DrawerForm {
  return {
    eta: c.eta ?? "",
    status: c.status,
    transporter: c.transporter ?? "",
    transportFee: c.transportFee ?? "",
    numberPlate: c.numberPlate ?? "",
    trackingLocation: c.trackingLocation ?? "",
    borderDate: c.borderDate ?? "",
    agent: c.agent ?? "",
    dutyFee: c.dutyFee ?? "",
    docReceived: c.docReceived === true,
    docsSentDate: c.docsSentDate ?? "",
    trackingLink: c.trackingLink ?? "",
    trackingDescription: c.trackingDescription ?? "",
    blDocs: c.blDocs ?? "",
    shopName: c.shopName ?? "",
  };
}

export const TRANSPORTER_OPTIONS = ["FARHAT", "CONTINENTAL", "KDOUH", "TRH"];
