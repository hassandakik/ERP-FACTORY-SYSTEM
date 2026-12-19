import { OFFLINE_API } from "@/lib/api/offlineEndpoints";
import { parseVerifiedIdentityResponses } from "./saveVerifiedOfflineReadBatchHelpers";
// Extracted from ./offlineReadCache.ts to keep that module under the source-size cap.
import { type ColdStartIdentity, type OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import { API } from "@/lib/api/endpoints";

/** The live identity responses a verification reads, or null when any request failed. */
export async function fetchIdentityResponses(): Promise<{
  user: unknown;
  selected: unknown;
  assignments: unknown;
} | null> {
  const [userRes, companyRes, assignmentsRes] = await Promise.all([
    fetch(API.auth.me.path, { credentials: "include", cache: "no-store" }),
    fetch(OFFLINE_API.identity.sessionCompany, { credentials: "include", cache: "no-store" }),
    fetch(OFFLINE_API.identity.userCompanies, { credentials: "include", cache: "no-store" }),
  ]);
  if (
    [userRes, companyRes, assignmentsRes].some(
      (res) => !res.ok || res.redirected || res.headers.has("X-ERP-Offline-Snapshot")
    )
  )
    return null;
  const user: unknown = await userRes.json();
  const selected: unknown = await companyRes.json();
  const assignments: unknown = await assignmentsRes.json();
  return { user, selected, assignments };
}

const COLD_IDENTITY_PATHS = [API.auth.me.path, OFFLINE_API.identity.sessionCompany, OFFLINE_API.identity.userCompanies] as const;
export function identityFingerprint(user: unknown, assignments: unknown, companyId: number): string {
  const u = user && typeof user === "object" ? (user as Record<string, unknown>) : {};
  const fields = [
    "id",
    "active",
    "role",
    "currentRole",
    "currentCompanyId",
    "assignedLocationId",
    "currentLocationId",
    "cashAccountId",
    "posStation",
    "currentPOSStation",
    "posViewOnly",
    "canSellNegativeStock",
    "canAccessCustomers",
    "canDeleteRecords",
    "daybookEditDays",
  ];
  const assignment = Array.isArray(assignments)
    ? assignments.find(
        (row) => row && typeof row === "object" && Number((row as Record<string, unknown>).companyId) === companyId
      )
    : null;
  const a = assignment && typeof assignment === "object" ? (assignment as Record<string, unknown>) : {};
  // Developer assignments synthesize createdAt on every GET. Compare only
  // authorization-bearing fields, not incidental timestamps or names.
  const membershipFields = [
    "id",
    "userId",
    "companyId",
    "companyActive",
    "companyType",
    "role",
    "assignedLocationId",
    "cashAccountId",
    "posStation",
    "canSellNegativeStock",
    "daybookEditDays",
    "canAccessCustomers",
    "canDeleteRecords",
    "posViewOnly",
  ];
  const membership = membershipFields.map((key) => a[key]);
  return JSON.stringify([fields.map((key) => u[key]), membership]);
}

export function hasSameIdentity(
  previous: ColdStartIdentity | undefined,
  user: unknown,
  assignments: unknown,
  actor: OfflineReadActor
) {
  return (
    !!previous &&
    identityFingerprint(previous[OFFLINE_API.identity.me], previous[OFFLINE_API.identity.userCompanies], actor.companyId) ===
      identityFingerprint(user, assignments, actor.companyId)
  );
}
export async function fetchRefreshIdentity(
  actor: OfflineReadActor,
  transport: typeof fetch,
  signal: AbortSignal,
  same: () => boolean,
  invalidate: () => Promise<void>
) {
  const responses = await Promise.all(
    COLD_IDENTITY_PATHS.map((url) =>
      transport(url, { method: "GET", credentials: "include", cache: "no-store", redirect: "error", signal })
    )
  );
  if (!same()) return null;
  if (responses.some((response) => response.status === 401 || response.status === 403)) {
    await invalidate();
    return null;
  }
  if (
    responses.some((response) => !response.ok || response.redirected || response.headers.has("X-ERP-Offline-Snapshot"))
  )
    return null;
  const [user, selected, assignments]: unknown[] = await Promise.all(responses.map((response) => response.json()));
  if (!same()) return null;
  const facts = parseVerifiedIdentityResponses(user, selected, assignments, actor.companyId);
  if (!facts.userActive || !facts.assigned || facts.userId !== actor.userId || facts.selectedId !== actor.companyId) {
    await invalidate();
    return null;
  }
  return { user, selected, assignments };
}
