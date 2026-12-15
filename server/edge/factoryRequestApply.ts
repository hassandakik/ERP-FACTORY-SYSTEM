/**
 * Full offline mode (Phase E): cloud apply handler for `factory.request.v1`, a
 * factory request a person made on a PC offline.
 *
 * 1. The route must be one of the offline factory routes
 *    (server/offline/factoryReplay/factoryOfflineRoutes.ts).
 * 2. The PC's own ids the request names become the cloud ids they were filed
 *    as; one not filed yet makes the apply wait.
 * 3. Every row the PC updated or deleted must still be, in the cloud, the row
 *    the PC saw (server/offline/factoryReplay/factoryRowCanonical.ts);
 *    otherwise the request is held (PHASE9_FACTORY_ROW_CHANGED) for an Admin
 *    or Developer to approve (the PC's request is replayed) or reject.
 * 4. The request is replayed through the live route, in this process, on the
 *    receipt's own transaction (server/lib/pinnedDbClient.ts), as the person
 *    with their CURRENT role in the cloud: the route's own checks, numbering,
 *    postings and audit run as for any request. A refusal (4xx) is held and can
 *    only be rejected; a server failure (5xx) is retried by the next run.
 * 5. The rows the replay created are paired with the rows the PC created
 *    (same table, same order) and filed, so later requests naming them are
 *    translated. A replay that created a different number of rows than the PC
 *    can only be rejected (PHASE9_FACTORY_REPLAY_DIVERGED).
 */
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { runWithPinnedDbClient } from "../lib/pinnedDbClient";
import { getReplayApp, injectRequest } from "../offline/factoryReplay/injectRequest";
import { matchFactoryOfflineRoute } from "../offline/factoryReplay/factoryOfflineRoutes";
import {
  canonicalFactoryRow,
  collectLocalIds,
  localIdOf,
  translateLocalIds,
} from "../offline/factoryReplay/factoryRowCanonical";
import { Phase9ApplyRefusal, Phase9EventConflict } from "./cloudEventStore.mjs";
import {
  PHASE9_FACTORY_REPLAY_APP_MISSING,
  PHASE9_FACTORY_REPLAY_FAILED,
  PHASE9_FACTORY_ROW_CHANGED_CONFLICT,
} from "./factoryRequestEnvelope.mjs";
import { Phase9PcRecordNotYetSynced, recordPhase9PcRecordMapping } from "./pcRecordMap.mjs";
import {
  authorize,
  insertedByTable,
  replaySession,
  replayUrl,
  type Queryable,
  type Phase9FactoryRequestEvent,
} from "./factoryRequestApplyHelpers";

/** Answers the next sync run retries: a server failure, a timeout, too early, or the request rate spent. */
const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([408, 425, 429]);
const retryable = (status: number) => status >= 500 || RETRYABLE_STATUSES.has(status);
// The changed-row check reads each row with factory_edge_lock_row_json (migration 0024): it stays locked
// until the receipt transaction ends, so no online change lands between the check and the replay.
export type { Phase9FactoryRequestEvent } from "./factoryRequestApplyHelpers";

type Context = {
  readonly overrideConflicts: readonly string[];
  readonly siteId?: string;
  readonly pcRecordSite?: string;
};

interface Result {
  outcome: "cloud-applied" | "already-present";
  cloudRef: number;
  businessDate: string;
}

/** The cloud ids the PC's own ids became, for this PC and company. */
async function filedIds(client: Queryable, site: string, companyId: number, ids: number[]) {
  if (!ids.length) return new Map<number, number>();
  const found = await client.query(
    `SELECT local_id, cloud_id FROM factory_edge_pc_record_map
      WHERE site_id = $1::uuid AND company_id = $2 AND local_id = ANY($3::int[])`,
    [site, companyId, ids]
  );
  return new Map(found.rows.map((row) => [Number(row.local_id), Number(row.cloud_id)]));
}

const keyText = (key: Record<string, unknown>) =>
  JSON.stringify(
    Object.entries(key)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => [k, String(v)])
  );
const digestOf = (table: string, row: Record<string, unknown>) =>
  createHash("sha256").update(canonicalFactoryRow(table, row)).digest("hex");

function refusalMessage(body: string): string {
  try {
    const parsed = JSON.parse(body) as { message?: unknown; code?: unknown };
    return String(parsed.code ?? parsed.message ?? "").slice(0, 300);
  } catch {
    return body.slice(0, 300);
  }
}

/** True when a key names a PC id that has not been filed in the cloud yet. */
function hasUnfiledLocalId(key: Record<string, unknown>, map: Map<number, number>) {
  return Object.values(key).some((value) => {
    const id = localIdOf(value);
    return id !== null && !map.has(id);
  });
}

/** The first route parameter that reads as a cloud row id. */
function pathRefOf(params: Record<string, string>, map: Map<number, number>) {
  return Object.values(params)
    .map((value) => Number(translateLocalIds(value, map)))
    .find((n) => Number.isSafeInteger(n) && n > 0 && n < 1_000_000_000);
}

async function apply(client: Queryable, event: Phase9FactoryRequestEvent, context: Context): Promise<Result> {
  const p = event.payload;
  const site = context.pcRecordSite ?? context.siteId;
  if (!site) throw new Phase9ApplyRefusal("PHASE9_PC_RECORD_SITE_MISSING");
  const match = matchFactoryOfflineRoute(p.method, p.path);
  if (!match || match.route.path !== p.route) {
    throw new Phase9EventConflict("PHASE9_FACTORY_ROUTE_NOT_OFFLINE", { method: p.method, route: p.route });
  }

  // 2. The PC's own ids: those the request names must be filed; those inside
  // its rows are translated where they are.
  const inserted = insertedByTable(p.writes);
  const insertedKeys = new Set(
    [...inserted.entries()].flatMap(([table, ids]) => ids.map((id) => `${table}:${keyText({ id })}`))
  );
  const named = new Set(p.localRefs);
  const candidates = collectLocalIds(
    p.writes.map((write) => [write.key, write.before]),
    new Set(named)
  );
  const map = await filedIds(client, site, event.companyId, [...candidates]);
  const missing = [...named].filter((id) => !map.has(id));
  if (missing.length) throw new Phase9PcRecordNotYetSynced(missing.map((id) => `row:${id}`));

  // 3. Rows the PC changed must be unchanged in the cloud.
  const changed: Array<{ table: string; key: Record<string, unknown> }> = [];
  const seen = new Set<string>();
  for (const write of p.writes) {
    if (write.op === "I") continue;
    const ident = `${write.table}:${keyText(write.key)}`;
    if (insertedKeys.has(ident) || seen.has(ident)) continue;
    seen.add(ident);
    const key = translateLocalIds(write.key, map);
    if (hasUnfiledLocalId(write.key, map)) {
      throw new Phase9PcRecordNotYetSynced([`row:${write.table}`]);
    }
    const found = await client.query("SELECT factory_edge_lock_row_json($1, $2::jsonb) AS row", [
      write.table,
      JSON.stringify(key),
    ]);
    const cloudRow = found.rows[0]?.row as Record<string, unknown> | null;
    // A row an earlier replay wrote for this PC is compared with the row as
    // that replay left it; any other with the row the PC saw.
    const stored = await client.query(
      "SELECT sha256 FROM factory_edge_pc_row_digests WHERE site_id = $1::uuid AND table_name = $2 AND row_key = $3",
      [site, write.table, keyText(key)]
    );
    const unchanged = !cloudRow
      ? false
      : stored.rows.length
        ? digestOf(write.table, cloudRow) === String(stored.rows[0].sha256)
        : canonicalFactoryRow(write.table, cloudRow) ===
          canonicalFactoryRow(write.table, translateLocalIds(write.before ?? {}, map));
    if (!unchanged) changed.push({ table: write.table, key });
  }
  if (changed.length && !context.overrideConflicts.includes(PHASE9_FACTORY_ROW_CHANGED_CONFLICT)) {
    throw new Phase9EventConflict(PHASE9_FACTORY_ROW_CHANGED_CONFLICT, { rows: changed.slice(0, 20) });
  }

  // 4. Replay through the live route on this transaction.
  const app = getReplayApp();
  if (!app) throw new Error(PHASE9_FACTORY_REPLAY_APP_MISSING);
  const positions = new Map<string, number | null>();
  for (const table of inserted.keys()) {
    const found = await client.query("SELECT factory_edge_serial_position($1) AS position", [table]);
    positions.set(table, found.rows[0]?.position == null ? null : Number(found.rows[0].position));
  }
  const { session, csrfToken } = await replaySession(client, event);
  const body = JSON.stringify(translateLocalIds(JSON.parse(p.bodyJson) as unknown, map));
  const response = await runWithPinnedDbClient(client as PoolClient, () =>
    injectRequest(app, {
      method: p.method,
      url: replayUrl(p.path, p.query, map),
      headers: { ...p.headers, "x-csrf-token": csrfToken },
      body,
      session,
    })
  );
  if (retryable(response.status)) throw new Error(PHASE9_FACTORY_REPLAY_FAILED);
  if (response.status < 200 || response.status >= 300) {
    throw new Phase9EventConflict("PHASE9_FACTORY_REQUEST_REFUSED", {
      status: response.status,
      message: refusalMessage(response.body),
    });
  }

  // 5. File the rows the replay created against the PC's.
  let firstCloudId: number | null = null;
  for (const [table, localIds] of inserted) {
    const position = positions.get(table);
    if (position === null || position === undefined) continue;
    const found = await client.query("SELECT x AS id FROM factory_edge_rows_inserted_since($1, $2) x", [
      table,
      position,
    ]);
    const cloudIds = found.rows.map((row) => Number(row.id));
    if (cloudIds.length !== localIds.length) {
      throw new Phase9EventConflict("PHASE9_FACTORY_REPLAY_DIVERGED", {
        table,
        pcRows: localIds.length,
        cloudRows: cloudIds.length,
      });
    }
    for (const [i, localId] of localIds.entries()) {
      await recordPhase9PcRecordMapping(client, {
        siteId: site,
        recordType: `row:${table}`,
        localId,
        cloudId: cloudIds[i],
        companyId: event.companyId,
        operationId: event.operationId,
      });
      firstCloudId ??= cloudIds[i];
    }
  }
  // 6. Remember each row this replay wrote for the PC, as it left it.
  const written = new Map<string, { table: string; key: Record<string, unknown>; op: string }>();
  for (const write of p.writes) {
    const key = translateLocalIds(write.key, map);
    const local = Object.keys(write.key).length === 1 ? localIdOf(write.key.id) : null;
    const cloudKey =
      write.op === "I" && local !== null
        ? await filedIds(client, site, event.companyId, [local]).then((m) => {
            const id = m.get(local);
            return id === undefined ? null : { id };
          })
        : Object.values(key).some((value) => localIdOf(value) !== null)
          ? null
          : key;
    if (!cloudKey) continue;
    written.set(`${write.table}:${keyText(cloudKey)}`, { table: write.table, key: cloudKey, op: write.op });
  }
  for (const { table, key, op } of written.values()) {
    const found = await client.query("SELECT factory_edge_row_json($1, $2::jsonb) AS row", [
      table,
      JSON.stringify(key),
    ]);
    const row = found.rows[0]?.row as Record<string, unknown> | null;
    if (op === "D" || !row) {
      await client.query(
        "DELETE FROM factory_edge_pc_row_digests WHERE site_id = $1::uuid AND table_name = $2 AND row_key = $3",
        [site, table, keyText(key)]
      );
      continue;
    }
    await client.query(
      `INSERT INTO factory_edge_pc_row_digests (site_id, company_id, table_name, row_key, sha256, operation_id)
       VALUES ($1::uuid, $2, $3, $4, $5, $6::uuid)
       ON CONFLICT (site_id, table_name, row_key)
       DO UPDATE SET sha256 = EXCLUDED.sha256, operation_id = EXCLUDED.operation_id, written_at = clock_timestamp()`,
      [site, event.companyId, table, keyText(key), digestOf(table, row), event.operationId]
    );
  }

  const pathRef = pathRefOf(match.params, map);
  return {
    outcome: "cloud-applied",
    cloudRef: firstCloudId ?? pathRef ?? event.companyId,
    businessDate: p.businessDate,
  };
}

/** Read back: every row the replay filed for this request exists. */
async function verify(client: Queryable, event: Phase9FactoryRequestEvent): Promise<boolean> {
  const filed = await client.query(
    "SELECT record_type, cloud_id FROM factory_edge_pc_record_map WHERE operation_id = $1::uuid AND company_id = $2",
    [event.operationId, event.companyId]
  );
  for (const row of filed.rows) {
    const table = String(row.record_type).slice("row:".length);
    const found = await client.query("SELECT factory_edge_row_json($1, $2::jsonb) IS NOT NULL AS present", [
      table,
      JSON.stringify({ id: Number(row.cloud_id) }),
    ]);
    if (found.rows[0]?.present !== true) return false;
  }
  return true;
}

export const phase9FactoryRequestApplyHandler = Object.freeze({ authorize, apply, verify });
