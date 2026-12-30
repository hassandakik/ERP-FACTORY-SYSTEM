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
import type { Request, Response } from "express";
import type { PoolClient } from "pg";
import { logger } from "../../lib/logger";
import { createPinnedDbScope } from "../../lib/pinnedDbClient";
import { withBaleNumberSource, type BaleNumberRun } from "../../services/factory/baleNumbers";
import { mayReplay } from "../../edge/factoryRequestApplyHelpers";
import type { FactoryOfflineMatch } from "../factoryReplay/factoryOfflineRoutes";
import { keepUploadBody } from "../requestReplay/requestBodyFile";
import { keepEntry } from "./factoryRequestEntry";

const UNFINISHED = "OFFLINE_PC_LOCAL_REQUEST_UNFINISHED";

type Chunk = string | Uint8Array;
type Callback = () => void;

/** Bale labels printed now get numbers of this PC's own range; the entry carries them to the cloud. */
function ownBaleNumbers(client: PoolClient, taken: BaleNumberRun[]) {
  return async (count: number) => {
    const { rows } = await client.query("SELECT pc_local.take_bale_numbers($1) AS first", [count]);
    taken.push({ first: Number(rows[0].first), count });
    return Number(rows[0].first);
  };
}

/** A connection of the local server's own pool (the PC's database). */
async function defaultTransactionConnect(): Promise<PoolClient> {
  const { pool } = await import("../../db");
  return pool.connect();
}

/** False when the cloud would refuse this person's entry later: said now, before anything is saved. */
function mayRecord(req: Request, match: FactoryOfflineMatch): boolean {
  const session = req.session as { currentRole?: unknown; posViewOnly?: unknown };
  return mayReplay(String(session.currentRole ?? ""), session.posViewOnly === true, match.route.path);
}

const bytesOf = (chunk: Chunk, encoding: unknown): Buffer =>
  typeof chunk === "string"
    ? Buffer.from(chunk, typeof encoding === "string" ? (encoding as BufferEncoding) : "utf8")
    : Buffer.from(chunk);

/** Where the PC's log of its own writes stands. */
async function lastWrite(client: PoolClient): Promise<number> {
  const { rows } = await client.query("SELECT COALESCE(max(id), 0)::bigint AS m FROM pc_local.local_writes");
  return Number(rows[0].m);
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
  if (!mayRecord(req, match)) {
    await done();
    res.status(423).json({ code: "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED" });
    return;
  }
  const client = await connectTransaction();
  const scope = createPinnedDbScope(client, { isolateFailures: true });
  const baleNumbers: BaleNumberRun[] = [];
  let finished = false;
  const close = async (commit: boolean) => {
    await scope.end();
    try {
      await client.query(commit ? "COMMIT" : "ROLLBACK");
    } finally {
      client.release();
      await done();
    }
  };
  try {
    const upload = await keepUploadBody(req);
    await client.query("BEGIN");
    const marker = await lastWrite(client);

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
      chunks.push(bytesOf(chunk, encoding));
      (typeof encoding === "function" ? encoding : callback)?.();
      return true;
    }) as typeof res.write;
    res.end = ((chunk?: Chunk | Callback, encoding?: BufferEncoding | Callback, _callback?: Callback) => {
      if (chunk !== undefined && chunk !== null && typeof chunk !== "function") {
        chunks.push(bytesOf(chunk, encoding));
      }
      if (finished) return res;
      finished = true;
      void (async () => {
        const ok = res.statusCode >= 200 && res.statusCode < 300;
        const replayed = (responseJson as { replayed?: unknown } | null)?.replayed === true;
        let refused = false;
        try {
          if (ok && !replayed && match.route.handling !== "local") {
            // A line the route writes after its answer belongs to the entry too.
            if (!(await scope.end())) throw new Error(UNFINISHED);
            await keepEntry(client, { req, match, marker, upload, baleNumbers });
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
    if (match.route.handling === "queued") {
      // Needs the internet: kept for the cloud to do on the next sync, never tried here.
      res.setHeader("X-Offline-Queued", "1");
      res.status(202).json({ success: true, queued: true, code: "OFFLINE_PC_LOCAL_QUEUED" });
      return;
    }
    await scope.run(async () => withBaleNumberSource(ownBaleNumbers(client, baleNumbers), next));
  } catch (error) {
    if (!finished) {
      finished = true;
      await close(false).catch(() => undefined);
    }
    throw error;
  }
}
