/**
 * Data one request leaves for a later one: a file behind a temporary link, or
 * the rows of a list read page by page. It is in temporary_server_data
 * (migration 0123) so any running server can answer the later request.
 *
 * Access is not checked here. Callers authorize every request themselves and
 * use ids nobody can guess; only a hash of the id is stored.
 */
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { constants, gunzip, gzip } from "node:zlib";
import { and, eq, gt, lte, sql } from "drizzle-orm";
import { temporaryServerData } from "@shared/schema";
import { db } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { logger } from "../lib/logger";

const compress = promisify(gzip);
const decompress = promisify(gunzip);

const storedId = (kind: string, id: string) => createHash("sha256").update(`${kind}:${id}`).digest("hex");
const expiry = (lifetimeMs: number) => sql`now() + ${lifetimeMs} * interval '1 millisecond'`;
const unexpired = (kind: string, id: string) =>
  and(eq(temporaryServerData.id, storedId(kind, id)), gt(temporaryServerData.expiresAt, sql`now()`));

/** Stores the data and removes what has expired. */
export async function saveTemporaryData(kind: string, id: string, payload: Buffer, lifetimeMs: number): Promise<void> {
  await db.delete(temporaryServerData).where(lte(temporaryServerData.expiresAt, sql`now()`));
  await db.insert(temporaryServerData).values({ id: storedId(kind, id), payload, expiresAt: expiry(lifetimeMs) });
}

export async function readTemporaryData(kind: string, id: string): Promise<Buffer | null> {
  const [row] = await db
    .select({ payload: temporaryServerData.payload })
    .from(temporaryServerData)
    .where(unexpired(kind, id));
  return row?.payload ?? null;
}

export async function deleteTemporaryData(kind: string, id: string): Promise<void> {
  await db.delete(temporaryServerData).where(eq(temporaryServerData.id, storedId(kind, id)));
}

/**
 * The shared copy of a list that its own server also keeps in memory. A
 * failure is logged and never thrown: that server can still serve the list.
 */
export const sharedListSnapshots = {
  async save(id: string, json: string, idleMs: number): Promise<void> {
    await logged("saved", async () => {
      const payload = await compress(json, { level: constants.Z_BEST_SPEED });
      await saveTemporaryData("list-snapshot", id, payload, idleMs);
    });
  },

  /** Keeps the copy for another idle period while the list is being read. */
  async extend(id: string, idleMs: number): Promise<void> {
    await logged("extended", async () => {
      await db
        .update(temporaryServerData)
        .set({ expiresAt: expiry(idleMs) })
        .where(unexpired("list-snapshot", id));
    });
  },

  /** The JSON another server stored, or null when it is unknown or expired. */
  async load(id: string): Promise<string | null> {
    const payload = await readTemporaryData("list-snapshot", id);
    return payload && (await decompress(payload)).toString("utf8");
  },
};

async function logged(what: string, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    logger.warn(`A list snapshot was not ${what} for other servers`, {
      module: "temporary-server-data",
      error: getErrorMessage(error),
    });
  }
}
