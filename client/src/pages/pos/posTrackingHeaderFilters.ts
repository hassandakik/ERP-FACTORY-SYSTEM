import { parseHeaderOperand, type HeaderKind } from "@shared/columnHeaderConditions";
import { createColumnHeaderContract, type ColumnHeaderFilters } from "@shared/columnHeaderFilters";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import { daysSincePortDeparture } from "./portDeparture";
import {
  COLUMN_DEFS,
  type ColumnKey,
  type PosContainerRow,
  type PosContainerTrackingResponse,
} from "./usePOSContainerTrackingStateHelpers";
import { posText } from "@/i18n/catalog/pos";

export const posTrackingKinds = {
  container: "text",
  supplier: "text",
  status: "text",
  eta: "date",
  portDeparture: "date",
  daysSinceDeparture: "number",
  truck: "text",
  location: "text",
  agent: "text",
  transporter: "text",
  docs: "text",
  docsSent: "date",
} as const satisfies Record<ColumnKey, HeaderKind>;

export const posTrackingHeaderContract = createColumnHeaderContract(
  COLUMN_DEFS.map((column) => column.key),
  posTrackingKinds
);

function dateValue(raw: string | null) {
  return raw && parseHeaderOperand("date", raw) !== null ? raw : null;
}

export function posTrackingHeaderValues(todayISO: string): ColumnValues<PosContainerRow, ColumnKey> {
  return {
    container: (row) => row.containerNumber || null,
    supplier: (row) => row.supplierCode || row.supplierName || null,
    status: (row) => row.status || null,
    eta: (row) => dateValue(row.eta),
    portDeparture: (row) => dateValue(row.portDepartureDate),
    daysSinceDeparture: (row) => {
      const days = daysSincePortDeparture(row.portDepartureDate, todayISO);
      return days === null ? null : String(days);
    },
    truck: (row) => row.numberPlate || null,
    location: (row) => row.trackingLocation || null,
    agent: (row) => row.agent || null,
    transporter: (row) => row.transporter || null,
    docs: (row) => (row.docReceived ? posText("pos.received") : posText("pos.pending")),
    docsSent: (row) => dateValue(row.docsSentDate),
  };
}

export function onlyVisiblePosTrackingHeaders(
  query: ColumnHeaderFilters<ColumnKey>,
  visible: ReadonlySet<ColumnKey>
): ColumnHeaderFilters<ColumnKey> {
  return {
    filters: Object.fromEntries(Object.entries(query.filters).filter(([key]) => visible.has(key as ColumnKey))),
    conditions: Object.fromEntries(
      Object.entries(query.conditions ?? {}).filter(([key]) => visible.has(key as ColumnKey))
    ),
    sort: query.sort && visible.has(query.sort.field) ? query.sort : undefined,
  };
}

export function assertCompletePosContainerData(
  data: unknown,
  expectedLocationId: number | null
): PosContainerTrackingResponse {
  const candidate = data as PosContainerTrackingResponse | null;
  const locationId = candidate?.assignedLocation?.id;
  if (
    !locationId ||
    !Number.isSafeInteger(locationId) ||
    locationId <= 0 ||
    (expectedLocationId !== null && locationId !== expectedLocationId)
  ) {
    throw new Error(posText("pos.containerResultsDoNot"));
  }
  if (
    !candidate ||
    !Array.isArray(candidate.containers) ||
    candidate.total !== candidate.containers.length ||
    candidate.containers.some((row) => !row || !Number.isSafeInteger(row.id)) ||
    new Set(candidate.containers.map((row) => row.id)).size !== candidate.containers.length
  ) {
    throw new Error(posText("pos.couldNotLoadThe"));
  }
  return candidate;
}
