import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { storedFiles } from "@shared/schema";
import { db } from "../../db";
import { retailMediaThumbnail } from "./retailMediaResponse";

/**
 * Finished product thumbnails, kept in memory.
 *
 * Making one reads the full photo (often several MB of base64) and decodes it,
 * two at a time, so a page of 60 products took seconds, again for every viewer.
 * Callers look the file up for the caller's company first; this never decides access.
 */
export interface RetailThumbnail {
  bytes: Buffer;
  type: string;
  cacheable: boolean;
  /** Hash of the photo the thumbnail was made from, for the HTTP validator. */
  fingerprint: string;
}

/** The photo as looked up for this request; `version` changes with every write to its row. */
export interface RetailPhotoRow {
  companyId: number;
  id: number;
  type: string;
  version: string;
}

/** Row version of a stored file: a new value after every update, without reading the photo. */
export const storedFileVersion = sql<string>`${storedFiles}.xmin::text || ':' || ${storedFiles}.ctid::text`;

const MAX_TOTAL_BYTES = 32 * 1024 * 1024;
const MAX_ENTRY_BYTES = 256 * 1024;
const kept = new Map<string, RetailThumbnail>();
const building = new Map<string, Promise<RetailThumbnail | null>>();
let keptBytes = 0;

function keep(key: string, thumbnail: RetailThumbnail): void {
  if (!thumbnail.cacheable || thumbnail.bytes.length > MAX_ENTRY_BYTES) return;
  kept.set(key, thumbnail);
  keptBytes += thumbnail.bytes.length;
  for (const [oldest, entry] of kept) {
    if (keptBytes <= MAX_TOTAL_BYTES) break;
    kept.delete(oldest);
    keptBytes -= entry.bytes.length;
  }
}

async function build(photo: RetailPhotoRow, edge: number | undefined): Promise<RetailThumbnail | null> {
  const [file] = await db
    .select({ data: storedFiles.fileData })
    .from(storedFiles)
    .where(and(eq(storedFiles.id, photo.id), eq(storedFiles.companyId, photo.companyId)))
    .limit(1);
  if (!file) return null;
  const fingerprint = createHash("sha256").update(file.data).digest("hex");
  return { ...(await retailMediaThumbnail(Buffer.from(file.data, "base64"), photo.type, edge)), fingerprint };
}

export async function readRetailThumbnail(photo: RetailPhotoRow, edge?: number): Promise<RetailThumbnail | null> {
  const key = [photo.companyId, photo.id, photo.type, photo.version, edge ?? "list"].join("|");
  const hit = kept.get(key);
  if (hit) {
    // Most recently used last, so the oldest is dropped first.
    kept.delete(key);
    kept.set(key, hit);
    return hit;
  }
  const running = building.get(key);
  if (running) return running;
  const work = build(photo, edge)
    .then((thumbnail) => {
      if (thumbnail) keep(key, thumbnail);
      return thumbnail;
    })
    .finally(() => building.delete(key));
  building.set(key, work);
  return work;
}
