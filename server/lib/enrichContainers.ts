// Extracted from ./gitHelpers.ts
import {
  INACTIVE_STATUSES,
  TRANSPORTER_OFFLOAD_DAYS,
  DEFAULT_OFFLOAD_DAYS,
  type RawContainerRow,
  type EnrichedContainer,
} from "./gitHelpersHelpers";

// ── Status constants ──────────────────────────────────────────────────────────

// DB stores "OFFLOADED" (all-caps) via storage.offloadContainer; include both casings.
export const INACTIVE_SET = new Set<string>([...INACTIVE_STATUSES, "OFFLOADED", "CLOSED", "COMPLETED"]);

// ── Transporter SLA windows (days from borderDate to maxOffloadDate) ──────────

// ── Access control ────────────────────────────────────────────────────────────

// ── Calculation helpers ───────────────────────────────────────────────────────

/**
 * Adds the transporter SLA days to borderDate.
 * Returns null if borderDate is absent or invalid.
 */
export function calcMaxOffloadDate(borderDate: string | null, transporter: string | null): string | null {
  if (!borderDate) return null;
  const d = new Date(borderDate);
  if (isNaN(d.getTime())) return null;
  const norm = (transporter ?? "").trim().toUpperCase();
  const days = TRANSPORTER_OFFLOAD_DAYS[norm] ?? DEFAULT_OFFLOAD_DAYS;
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Days the container has been sitting at port since its ETA, with no truck
 * assigned yet. Returns null when:
 *   - truck is already assigned (numberPlate is set)  → resets to "—"
 *   - ETA is unknown
 *   - container arrived today or hasn't arrived yet
 */
export function calcDaysDelayed(eta: string | null, numberPlate: string | null): number | null {
  if (numberPlate && numberPlate.trim()) return null;
  if (!eta) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const arrival = new Date(eta);
  if (isNaN(arrival.getTime())) return null;
  const diffMs = today.getTime() - arrival.getTime();
  if (diffMs <= 0) return null;
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * True when documents are received from the agent but not yet sent onward.
 */
export function calcDocsReadyNotSent(docReceived: boolean | null, docsSentDate: string | null): boolean {
  return docReceived === true && !docsSentDate;
}

/**
 * True when maxOffloadDate has passed and the container is still active.
 */
export function calcIsOverdue(maxOffloadDate: string | null, status: string): boolean {
  if (!maxOffloadDate || INACTIVE_SET.has(status)) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const max = new Date(maxOffloadDate);
  if (isNaN(max.getTime())) return false;
  return max < today;
}

/**
 * Attaches computed fields and company name to each raw container row.
 */
export function enrichContainers(rows: RawContainerRow[], nameMap: Record<number, string>): EnrichedContainer[] {
  return rows.map((r) => {
    const maxOffloadDate = calcMaxOffloadDate(r.borderDate, r.transporter);
    return {
      ...r,
      companyName: nameMap[r.companyId] ?? `Company ${r.companyId}`,
      ...(r.linkedDestinationCompanyIds?.length
        ? {
            linkedDestinationCompanies: [...new Set(r.linkedDestinationCompanyIds)].map((id) => ({
              id,
              name: nameMap[id] ?? `Company ${id}`,
            })),
          }
        : {}),
      maxOffloadDate,
      daysDelayed: calcDaysDelayed(r.eta, r.numberPlate),
      docsReadyNotSent: calcDocsReadyNotSent(r.docReceived, r.docsSentDate),
      isOverdue: calcIsOverdue(maxOffloadDate, r.status),
    };
  });
}
