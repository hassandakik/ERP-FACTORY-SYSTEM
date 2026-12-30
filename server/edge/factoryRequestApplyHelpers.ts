// Extracted from ./factoryRequestApply.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { NO_BACK_OFFICE_WRITE_ROLES } from "@shared/roleGroups";
import { randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { localIdOf } from "../offline/factoryReplay/factoryRowCanonical";
import { Phase9EventConflict } from "./cloudEventStore.mjs";
import { type Phase9FactoryRequestPayload, type Phase9FactoryWrite } from "./factoryRequestEnvelope.mjs";

export type Queryable = Pick<PoolClient, "query">;

export interface Phase9FactoryRequestEvent {
  sequence: string;
  operationId: string;
  companyId: number;
  actorUserId: string;
  kind: string;
  localRef: number;
  payload: Phase9FactoryRequestPayload;
  payloadSha256: string;
}

// Same restricted-role refusal as the other Phase 9 cloud apply handlers.

/**
 * Whether this role's recorded requests may be replayed. A cashier's may on the
 * till's own routes (which check the cashier's rights themselves), nowhere else.
 */
export function mayReplay(role: string, posViewOnly: boolean, path: string): boolean {
  if (posViewOnly) return false;
  return (
    !NO_BACK_OFFICE_WRITE_ROLES.has(role) || (hasRolePermission(role, "pos.terminal") && path.startsWith("/api/pos/"))
  );
}

const ROLE_COLUMNS = `r.role, r.assigned_location_id, r.pos_station, r.cash_account_id, r.can_sell_negative_stock,
  r.pos_view_only, r.daybook_edit_days, r.can_access_customers, r.can_delete_records`;

async function roleRow(client: Queryable, userId: string, companyId: number) {
  const found = await client.query(
    `SELECT u.active, u.username, ${ROLE_COLUMNS} FROM users u
       JOIN user_company_roles r ON r.user_id = u.id AND r.company_id = $2
      WHERE u.id = $1`,
    [userId, companyId]
  );
  return found.rows[0] as Record<string, unknown> | undefined;
}

/** CURRENT cloud access to the company (and the factory company) the request was made in. */
export async function authorize(client: Queryable, event: Phase9FactoryRequestEvent): Promise<void> {
  for (const companyId of new Set([event.companyId, event.payload.factoryCompanyId ?? event.companyId])) {
    const row = await roleRow(client, event.actorUserId, companyId);
    if (!row || row.active !== true) {
      throw new Phase9EventConflict("PHASE9_ACTOR_ACCESS_REVOKED", { actorUserId: event.actorUserId, companyId });
    }
    // Like every other offline apply handler: a read-only or Create Only actor's
    // offline request is refused before any business data is read. Cross-company
    // replay requires write permission in BOTH company contexts.
    if (!mayReplay(String(row.role), row.pos_view_only === true, event.payload.path)) {
      throw new Phase9EventConflict("PHASE9_ACTOR_ROLE_NOT_PERMITTED", {
        actorUserId: event.actorUserId,
        companyId,
        role: String(row.role),
      });
    }
  }
}

/** The rows this request inserts on the PC, by table, in id order (single integer "id" keys only). */
export function insertedByTable(writes: readonly Phase9FactoryWrite[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const write of writes) {
    if (write.op !== "I") continue;
    const columns = Object.keys(write.key);
    const id = columns.length === 1 && columns[0] === "id" ? localIdOf(write.key.id) : null;
    if (id === null) continue;
    out.set(write.table, [...(out.get(write.table) ?? []), id]);
  }
  for (const ids of out.values()) ids.sort((a, b) => a - b);
  return out;
}

/** The replay's session: the person in the cloud as signing in and choosing the company would make it. */
export async function replaySession(client: Queryable, event: Phase9FactoryRequestEvent) {
  const row = await roleRow(client, event.actorUserId, event.companyId);
  if (!row || row.active !== true) throw new Phase9EventConflict("PHASE9_ACTOR_ACCESS_REVOKED", {});
  const credential = await client.query("SELECT credential_version FROM user_credential_versions WHERE user_id = $1", [
    event.actorUserId,
  ]);
  const version = Number(credential.rows[0]?.credential_version ?? 0) || 0;
  const now = Date.now();
  const csrfToken = randomBytes(32).toString("hex");
  const noop = (callback?: (error?: unknown) => void) => {
    callback?.();
  };
  const session: Record<string, unknown> = {
    id: `offline-replay-${event.operationId}`,
    cookie: { maxAge: null, originalMaxAge: null },
    userId: event.actorUserId,
    username: String(row.username ?? event.payload.actorUsername),
    currentCompanyId: event.companyId,
    currentRole: String(row.role),
    currentLocationId: row.assigned_location_id ?? null,
    currentPOSStation: row.pos_station ?? null,
    cashAccountId: row.cash_account_id ?? null,
    canSellNegativeStock: row.can_sell_negative_stock === true,
    posViewOnly: row.pos_view_only === true,
    daybookEditDays: Number(row.daybook_edit_days ?? 0),
    canAccessCustomers: row.can_access_customers === true,
    canDeleteRecords: row.can_delete_records === true,
    createdAt: now,
    lastSeenAt: now,
    credentialVersion: version,
    activeCredentialVersion: version,
    credentialVersionCheckedAt: now,
    companySelectedAt: now,
    csrfToken,
    save: noop,
    reload: noop,
    regenerate: noop,
    destroy: noop,
    touch: () => undefined,
    resetMaxAge: () => undefined,
  };
  if (event.payload.factoryCompanyId !== null) session.factoryCompanyId = event.payload.factoryCompanyId;
  return { session, csrfToken };
}

export function replayUrl(path: string, query: string, map: ReadonlyMap<number, number>): string {
  const translatedPath = path
    .split("/")
    .map((segment) => {
      const local = localIdOf(segment);
      return local !== null && map.has(local) ? String(map.get(local)) : segment;
    })
    .join("/");
  if (!query) return translatedPath;
  const params = new URLSearchParams(query);
  const out = new URLSearchParams();
  for (const [name, value] of params) {
    const local = localIdOf(value);
    out.append(name, local !== null && map.has(local) ? String(map.get(local)) : value);
  }
  return `${translatedPath}?${out.toString()}`;
}
