/**
 * Full offline mode (Phase E): records a factory request made on a PC in entry
 * mode (server/offline/factoryReplay/factoryOfflineRoutes.ts).
 *
 * The request runs on ONE local transaction that every database call of the
 * route goes through (server/lib/pinnedDbClient.ts). The PC's write capture
 * (pc_local.local_writes) logs each row the route inserts, updates or
 * deletes; when the route answers 2xx, those rows, with the request as the
 * person made it, become a `factory.request.v1` entry in pc_local.outbox, and
 * the route's writes and the entry commit together. Any other answer rolls
 * everything back. The answer reaches the screen only after that commit or
 * rollback, so the screen never shows a save that was not kept.
 */
import { utcToday } from "../../lib/dateUtils";
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import type { PoolClient } from "pg";
import { logger } from "../../lib/logger";
import { runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import {
  PHASE9_FACTORY_REPLAY_HEADERS,
  phase9FactoryRequestEnvelope,
  type Phase9FactoryWrite,
} from "../../edge/factoryRequestEnvelope.mjs";
import type { FactoryOfflineMatch } from "../factoryReplay/factoryOfflineRoutes";
import { collectLocalIds } from "../factoryReplay/factoryRowCanonical";

type Chunk = string | Uint8Array;
type Callback = () => void;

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

async function buildEntry(client: PoolClient, req: Request, match: FactoryOfflineMatch, marker: number) {
  const written = await client.query(
    `SELECT table_name, row_key, op, old_row FROM pc_local.local_writes
      WHERE id > $1 AND factory_edge_xid_is_current(xmin) ORDER BY id`,
    [marker]
  );
  const writes = writesOf(written.rows as LocalWrite[]);
  if (!writes.length) return null;
  const [path, query = ""] = req.originalUrl.split("?", 2);
  // The PC's own ids the request names (a row it created earlier).
  const candidates = [...collectLocalIds([match.params, Object.fromEntries(new URLSearchParams(query)), req.body])];
  const named = candidates.length
    ? (
        await client.query(
          `SELECT v FROM unnest($1::bigint[]) AS v
            WHERE EXISTS (SELECT 1 FROM pc_local.id_slots s
                           WHERE v >= 1000000000 + s.slot::bigint * 1000000
                             AND v < 1000000000 + (s.slot::bigint + 1) * 1000000)`,
          [candidates]
        )
      ).rows.map((row) => Number(row.v))
    : [];
  const firstInsert = writes.find((w) => w.op === "I" && Object.keys(w.key).length === 1 && Number(w.key.id) >= 1e9);
  const localRef = firstInsert
    ? Number(firstInsert.key.id)
    : Number((await client.query("SELECT nextval('pc_local.local_ref_seq')::integer AS n")).rows[0].n);
  const session = req.session as {
    userId?: unknown;
    username?: unknown;
    currentCompanyId?: unknown;
    factoryCompanyId?: unknown;
  };
  const factoryCompanyId = Number(session.factoryCompanyId);
  const clientDate = header(req, "x-client-date");
  return phase9FactoryRequestEnvelope({
    requestId: randomUUID(),
    companyId: Number(session.currentCompanyId),
    factoryCompanyId: Number.isSafeInteger(factoryCompanyId) && factoryCompanyId > 0 ? factoryCompanyId : null,
    actorUserId: String(session.userId),
    actorUsername: String(session.username ?? "unknown"),
    businessDate: clientDate && /^\d{4}-\d{2}-\d{2}$/.test(clientDate) ? clientDate : utcToday(),
    method: req.method.toUpperCase() as "POST" | "PUT" | "PATCH" | "DELETE",
    route: match.route.path,
    path,
    query,
    headers: Object.fromEntries(
      PHASE9_FACTORY_REPLAY_HEADERS.map((name) => [name, header(req, name)]).filter(
        (entry): entry is [string, string] => entry[1] !== null
      )
    ),
    bodyJson: JSON.stringify(req.body ?? {}),
    localRef,
    localRefs: named,
    writes,
  });
}

/** A connection of the local server's own pool (the PC's database). */
async function defaultTransactionConnect(): Promise<PoolClient> {
  const { pool } = await import("../../db");
  return pool.connect();
}

/**
 * Runs the request on a pinned local transaction and records it. `done`
 * releases the caller's entry lock once the transaction has finished.
 */
export async function captureFactoryRequest(
  req: Request,
  res: Response,
  next: () => void,
  match: FactoryOfflineMatch,
  done: () => Promise<void>,
  connectTransaction: () => Promise<PoolClient> = defaultTransactionConnect
): Promise<void> {
  const client = await connectTransaction();
  let finished = false;
  const close = async (commit: boolean) => {
    try {
      await client.query(commit ? "COMMIT" : "ROLLBACK");
    } finally {
      client.release();
      await done();
    }
  };
  try {
    await client.query("BEGIN");
    const marker = Number(
      (await client.query("SELECT COALESCE(max(id), 0)::bigint AS m FROM pc_local.local_writes")).rows[0].m
    );

    // Hold the answer until the transaction is decided.
    const chunks: Buffer[] = [];
    const write = res.write.bind(res);
    const end = res.end.bind(res);
    let responseJson: unknown = null;
    const json = res.json.bind(res);
    res.json = (payload: unknown) => {
      responseJson = payload;
      return json(payload);
    };
    res.write = ((chunk: Chunk, encoding?: BufferEncoding | Callback, callback?: Callback) => {
      chunks.push(
        typeof chunk === "string"
          ? Buffer.from(chunk, typeof encoding === "string" ? encoding : "utf8")
          : Buffer.from(chunk)
      );
      (typeof encoding === "function" ? encoding : callback)?.();
      return true;
    }) as typeof res.write;
    res.end = ((chunk?: Chunk | Callback, encoding?: BufferEncoding | Callback, _callback?: Callback) => {
      if (chunk !== undefined && chunk !== null && typeof chunk !== "function") {
        chunks.push(
          typeof chunk === "string"
            ? Buffer.from(chunk, typeof encoding === "string" ? encoding : "utf8")
            : Buffer.from(chunk)
        );
      }
      if (finished) return res;
      finished = true;
      void (async () => {
        const ok = res.statusCode >= 200 && res.statusCode < 300;
        const replayed = (responseJson as { replayed?: unknown } | null)?.replayed === true;
        let refused = false;
        try {
          if (ok && !replayed) {
            const entry = await buildEntry(client, req, match, marker);
            if (entry) {
              await client.query(
                `INSERT INTO pc_local.outbox (operation_id, kind, input, envelope, local_ref, user_id, company_id, status)
                 VALUES ($1::uuid, $2, '{}'::jsonb, $3::jsonb, $4, $5, $6, 'pending')`,
                [entry.requestId, entry.kind, JSON.stringify(entry), entry.localRef, entry.actorUserId, entry.companyId]
              );
            }
            await close(true);
          } else {
            await close(false);
          }
        } catch (error) {
          refused = true;
          logger.error("[pc-local] factory request not recorded", { route: match.route.path, error: String(error) });
          await close(false).catch(() => undefined);
        }
        res.write = write;
        res.end = end;
        if (refused) {
          chunks.length = 0;
          res.statusCode = 423;
          res.removeHeader("content-length");
          res.setHeader("content-type", "application/json; charset=utf-8");
          end(JSON.stringify({ code: "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED" }));
          return;
        }
        if (chunks.length) write(Buffer.concat(chunks));
        end();
      })();
      return res;
    }) as typeof res.end;
    res.on("close", () => {
      if (finished) return;
      finished = true;
      void close(false).catch(() => undefined);
    });
    await runWithPinnedDbClient(client, async () => next());
  } catch (error) {
    if (!finished) {
      finished = true;
      await close(false).catch(() => undefined);
    }
    throw error;
  }
}
