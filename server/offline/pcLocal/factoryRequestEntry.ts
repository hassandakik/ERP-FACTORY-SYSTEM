/**
 * Full offline mode (Phase E): the entry a recorded request becomes, built from
 * the rows it changed and kept in pc_local.outbox in the same transaction
 * (factoryRequestCapture.ts).
 */
import { randomUUID } from "node:crypto";
import type { Request } from "express";
import type { PoolClient } from "pg";
import { businessToday } from "../../lib/dateUtils";
import {
  PHASE9_FACTORY_REPLAY_HEADERS,
  phase9FactoryRequestEnvelope,
  type Phase9FactoryWrite,
} from "../../edge/factoryRequestEnvelope.mjs";
import type { BaleNumberRun } from "../../services/factory/baleNumbers";
import type { FactoryOfflineMatch } from "../factoryReplay/factoryOfflineRoutes";
import { collectLocalIds } from "../factoryReplay/factoryRowCanonical";
import { describeBody, largeJsonBody, localIdsInBody, type KeptBody } from "../requestReplay/requestBodyFile";
import { namedPcRecords, wroteElsewhere } from "./namedPcRecords";

interface LocalWrite {
  table_name: string;
  row_key: Record<string, string | number | boolean | null>;
  op: "I" | "U" | "D";
  old_row: Record<string, unknown> | null;
}

/** The rows this request changed, once per row: an insert stays an insert; else the row as first seen. */
function writesOf(rows: readonly LocalWrite[]): Phase9FactoryWrite[] {
  const byRow = new Map<string, Phase9FactoryWrite>();
  for (const row of rows) {
    const ident = `${row.table_name}:${JSON.stringify(Object.entries(row.row_key).sort())}`;
    const prior = byRow.get(ident);
    if (prior) {
      if (prior.op !== "I" && row.op === "D") prior.op = "D";
      continue;
    }
    byRow.set(ident, {
      table: row.table_name,
      op: row.op,
      key: row.row_key,
      before: row.op === "I" ? null : (row.old_row ?? {}),
    });
  }
  return [...byRow.values()];
}

function header(req: Request, name: string): string | null {
  const value = req.headers[name];
  const text = Array.isArray(value) ? value[0] : value;
  return typeof text === "string" && text.trim() ? text.slice(0, 500) : null;
}

/** An entry holds at most this many changed rows; the cloud refuses more. */
const MAX_WRITES = 5000;

/** The rows the entry carries. Work held for approval runs over the cloud's own rows, so it may leave changed ones out. */
function carriedWrites(all: Phase9FactoryWrite[], match: FactoryOfflineMatch) {
  if (all.length <= MAX_WRITES || match.route.handling !== "review") return all;
  return all.filter((write) => write.op === "I").slice(0, MAX_WRITES);
}

/** A request being recorded: what it is, and what it used so far. */
export interface Recording {
  req: Request;
  match: FactoryOfflineMatch;
  /** The last captured write before it. */
  marker: number;
  upload: KeptBody | null;
  baleNumbers: BaleNumberRun[];
}

/** Who made the request, for which company and business day. */
function madeBy(req: Request) {
  const session = req.session as {
    userId?: unknown;
    username?: unknown;
    currentCompanyId?: unknown;
    factoryCompanyId?: unknown;
  };
  const factoryCompanyId = Number(session.factoryCompanyId);
  const clientDate = header(req, "x-client-date");
  return {
    companyId: Number(session.currentCompanyId),
    factoryCompanyId: Number.isSafeInteger(factoryCompanyId) && factoryCompanyId > 0 ? factoryCompanyId : null,
    actorUserId: String(session.userId),
    actorUsername: String(session.username ?? "unknown"),
    businessDate: clientDate && /^\d{4}-\d{2}-\d{2}$/.test(clientDate) ? clientDate : businessToday(),
  };
}

/** The row the request created first, or a number of its own when it created none. */
async function referenceOf(client: PoolClient, writes: Phase9FactoryWrite[]): Promise<number> {
  const created = writes.find((w) => w.op === "I" && Object.keys(w.key).length === 1 && Number(w.key.id) >= 1e9);
  if (created) return Number(created.key.id);
  return Number((await client.query("SELECT nextval('pc_local.local_ref_seq')::integer AS n")).rows[0].n);
}

/**
 * An answer that changed nothing has nothing to send. One that changed only rows the PC does not
 * keep a copy of (a personal setting, a cloud-only list) is still sent: the cloud does it there.
 */
async function sentWithoutWrites(client: PoolClient, match: FactoryOfflineMatch) {
  return match.route.handling === "queued" || (await wroteElsewhere(client));
}

/** The PC's own ids the request names (rows it created earlier). */
async function namedBy(client: PoolClient, { req, match }: Recording, query: string, kept: KeptBody | null) {
  const named = [match.params, Object.fromEntries(new URLSearchParams(query)), kept ? null : req.body];
  return namedPcRecords(client, [...collectLocalIds(named, kept ? await localIdsInBody(kept) : undefined)]);
}

async function buildEntry(client: PoolClient, recording: Recording) {
  const { req, match, marker, upload, baleNumbers } = recording;
  const written = await client.query(
    `SELECT table_name, row_key, op, old_row FROM pc_local.local_writes
      WHERE id > $1 AND factory_edge_xid_is_current(xmin) ORDER BY id`,
    [marker]
  );
  const writes = carriedWrites(writesOf(written.rows as LocalWrite[]), match);
  if (!writes.length && !(await sentWithoutWrites(client, match))) return null;
  const [path, query = ""] = req.originalUrl.split("?", 2);
  const bodyJson = JSON.stringify(req.body ?? {});
  const kept = upload ?? largeJsonBody(bodyJson);
  const entry = phase9FactoryRequestEnvelope({
    requestId: randomUUID(),
    ...madeBy(req),
    method: req.method.toUpperCase() as "POST" | "PUT" | "PATCH" | "DELETE",
    route: match.route.path,
    path,
    query,
    headers: Object.fromEntries(
      PHASE9_FACTORY_REPLAY_HEADERS.map((name) => [name, header(req, name)]).filter(
        (entry): entry is [string, string] => entry[1] !== null
      )
    ),
    bodyJson: kept ? "null" : bodyJson,
    localRef: await referenceOf(client, writes),
    localRefs: await namedBy(client, recording, query, kept),
    writes,
    ...(kept ? { bodyFile: describeBody(kept) } : {}),
    ...(baleNumbers.length ? { baleNumbers } : {}),
  });
  return { entry, bytes: kept?.bytes ?? null };
}

/** Keeps the entry, and the bytes that go to the cloud before it. */
export async function keepEntry(client: PoolClient, recording: Recording) {
  const built = await buildEntry(client, recording);
  if (!built) return;
  const { entry, bytes } = built;
  await client.query(
    `INSERT INTO pc_local.outbox (operation_id, kind, input, envelope, local_ref, user_id, company_id, status)
     VALUES ($1::uuid, $2, '{}'::jsonb, $3::jsonb, $4, $5, $6, 'pending')`,
    [entry.requestId, entry.kind, JSON.stringify(entry), entry.localRef, entry.actorUserId, entry.companyId]
  );
  if (bytes) {
    await client.query("INSERT INTO pc_local.request_files (operation_id, content) VALUES ($1::uuid, $2)", [
      entry.requestId,
      bytes,
    ]);
  }
}
