/**
 * The one JSONCargo arrival-date refresh, for ERP and Factory containers.
 *
 * It is deliberately independent of the multi-provider status and location tracking:
 * it only updates the arrival date, on its own weekly cadence (JSONCARGO_REFRESH_HOURS,
 * default 168h), for the four supported carriers. An existing date is never blanked.
 *
 * Never expose the JSONCargo API key, raw HTTP responses or internal error detail to
 * API clients: only the safe status and message shapes in jsonCargoTrackingServiceHelpers.
 */
import { getErrorMessage } from "../../lib/httpHandlers";
import {
  track,
  isConfigured,
  isValidContainerNumber,
  normalizeJsonCargoCarrier,
  SUPPORTED_CARRIERS,
  type JsonCargoCarrier,
  type JsonCargoTrackResult,
} from "../../lib/trackingProviders/jsonCargoProvider";
import {
  INACTIVE_STATUSES,
  refreshWindowHours,
  friendlyMessage,
  BULK_CONCURRENCY,
  BULK_MAX_BATCH,
  type JsonCargoRefreshResult,
  type JsonCargoRefreshStatus,
  type JsonCargoBulkSummary,
  type JsonCargoEtaSummary,
} from "./jsonCargoTrackingServiceHelpers";

export type RefreshOptions = { forceRefresh?: boolean; companyId?: number };

interface TrackingState {
  status: string | null;
  trackingCarrierHint: string | null;
  trackingEnabled: boolean | null;
}

interface EtaContainer extends TrackingState {
  id: number;
  containerNumber: string;
  eta: string | null;
  jsonCargoLastCheckedAt: Date | null;
}

interface CheckOutcome {
  jsonCargoLastCheckedAt: Date;
  jsonCargoTrackingStatus: "SUCCESS" | "NO_ETA" | "NOT_FOUND" | "ERROR";
  jsonCargoError: string | null;
}

/** Where the containers live. Everything else is the same for ERP and Factory. */
export interface EtaContainerStore {
  find(containerId: number, companyId?: number): Promise<EtaContainer | undefined>;
  /** Every container of the company, or of all companies without one. */
  list(companyId?: number): Promise<Array<TrackingState & { id: number; jsonCargoTrackingStatus: string | null }>>;
  /** Record a check; `eta` only when the carrier gave a date. */
  save(containerId: number, outcome: CheckOutcome, eta?: string): Promise<unknown>;
}

const isInactive = (row: TrackingState) => INACTIVE_STATUSES.includes((row.status || "").toLowerCase());

function checkedRecently(row: EtaContainer): boolean {
  if (!row.jsonCargoLastCheckedAt) return false;
  return Date.now() - row.jsonCargoLastCheckedAt.getTime() < refreshWindowHours() * 60 * 60 * 1000;
}

/** Why this container is not looked up now, or the carrier to ask. */
function planCheck(
  row: EtaContainer,
  forceRefresh?: boolean
): { skip: JsonCargoRefreshStatus } | { carrier: JsonCargoCarrier } {
  if (isInactive(row)) return { skip: "inactive" };
  const carrier = normalizeJsonCargoCarrier(row.trackingCarrierHint);
  if (!carrier) return { skip: "unsupported_carrier" };
  if (!isValidContainerNumber(row.containerNumber)) return { skip: "invalid_container_number" };
  if (!forceRefresh && checkedRecently(row)) return { skip: "skipped_recent" };
  return isConfigured() ? { carrier } : { skip: "not_configured" };
}

function reply(
  row: EtaContainer,
  status: JsonCargoRefreshStatus,
  newEta = row.eta,
  message = friendlyMessage(status, newEta)
): JsonCargoRefreshResult {
  return { containerId: row.id, containerNumber: row.containerNumber, oldEta: row.eta, status, newEta, message };
}

/** Save what the carrier answered. Every attempt is recorded, so the scheduler does not use up the weekly quota. */
async function recordAnswer(
  store: EtaContainerStore,
  row: EtaContainer,
  answer: JsonCargoTrackResult
): Promise<JsonCargoRefreshResult> {
  const save = (jsonCargoTrackingStatus: CheckOutcome["jsonCargoTrackingStatus"], error: string | null, eta?: string) =>
    store.save(row.id, { jsonCargoLastCheckedAt: new Date(), jsonCargoTrackingStatus, jsonCargoError: error }, eta);

  if (answer.errorCategory === "not_found") {
    await save("NOT_FOUND", null);
    return reply(row, "not_found");
  }
  if (!answer.success) {
    await save("ERROR", answer.errorCategory);
    return reply(row, "error");
  }
  if (!answer.eta) {
    await save("NO_ETA", null);
    return reply(row, "no_eta");
  }
  await save("SUCCESS", null, answer.eta);
  return reply(row, answer.eta === row.eta ? "unchanged" : "updated", answer.eta);
}

/** Refresh one container, honoring the weekly window unless `forceRefresh` is set. */
async function refreshOne(
  store: EtaContainerStore,
  containerId: number,
  opts: RefreshOptions = {}
): Promise<JsonCargoRefreshResult> {
  const row = await store.find(containerId, opts.companyId);
  if (!row) throw new Error("Container not found");
  if (!isInactive(row) && row.trackingEnabled === false && !opts.forceRefresh) {
    return reply(row, "inactive", row.eta, "Tracking is disabled for this container.");
  }
  const plan = planCheck(row, opts.forceRefresh);
  if ("skip" in plan) return reply(row, plan.skip);
  return recordAnswer(store, row, await track(row.containerNumber, plan.carrier));
}

/** The containers a bulk refresh covers when no ids are given. */
async function trackableIds(store: EtaContainerStore, companyId?: number): Promise<number[]> {
  const rows = await store.list(companyId);
  return rows
    .filter(
      (row) => row.trackingEnabled === true && !isInactive(row) && normalizeJsonCargoCarrier(row.trackingCarrierHint)
    )
    .map((row) => row.id);
}

function summarize(results: JsonCargoRefreshResult[]): JsonCargoBulkSummary {
  const count = (...statuses: JsonCargoRefreshStatus[]) => results.filter((r) => statuses.includes(r.status)).length;
  return {
    total: results.length,
    updated: count("updated"),
    unchanged: count("unchanged"),
    noEta: count("no_eta"),
    notFound: count("not_found"),
    skippedRecent: count("skipped_recent"),
    unsupportedCarrier: count("unsupported_carrier"),
    inactive: count("inactive"),
    errors: count("error", "not_configured"),
    results,
  };
}

/** Refresh many containers, each once, a few at a time. Without ids: every one that can be tracked. */
async function refreshMany(
  store: EtaContainerStore,
  containerIds?: number[],
  opts: RefreshOptions = {}
): Promise<JsonCargoBulkSummary> {
  const wanted = containerIds?.length ? [...new Set(containerIds)] : await trackableIds(store, opts.companyId);
  const ids = wanted.slice(0, BULK_MAX_BATCH);
  const results: JsonCargoRefreshResult[] = [];
  let cursor = 0;

  async function worker() {
    while (cursor < ids.length) {
      const id = ids[cursor++];
      try {
        results.push(await refreshOne(store, id, opts));
      } catch (err: unknown) {
        const message = getErrorMessage(err) ?? "Refresh failed";
        results.push({ containerId: id, containerNumber: null, status: "error", oldEta: null, newEta: null, message });
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(BULK_CONCURRENCY, ids.length) }, () => worker()));
  return summarize(results);
}

/** Lightweight dashboard summary: no per-container detail, no secrets. */
async function etaSummary(store: EtaContainerStore, companyId?: number): Promise<JsonCargoEtaSummary> {
  const eligible = (await store.list(companyId)).filter(
    (row) => row.trackingEnabled !== false && !isInactive(row) && normalizeJsonCargoCarrier(row.trackingCarrierHint)
  );
  const byStatus: Record<string, number> = {};
  for (const row of eligible) {
    const key = row.jsonCargoTrackingStatus || "NEVER_CHECKED";
    byStatus[key] = (byStatus[key] || 0) + 1;
  }
  return {
    configured: isConfigured(),
    refreshWindowHours: refreshWindowHours(),
    supportedCarriers: SUPPORTED_CARRIERS,
    eligibleContainers: eligible.length,
    byStatus,
  };
}

export function jsonCargoEtaService(store: EtaContainerStore) {
  return {
    refreshOne: (containerId: number, opts?: RefreshOptions) => refreshOne(store, containerId, opts),
    refreshMany: (containerIds?: number[], opts?: RefreshOptions) => refreshMany(store, containerIds, opts),
    summary: (companyId?: number) => etaSummary(store, companyId),
  };
}
