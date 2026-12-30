/**
 * Full offline mode: request bodies a PC keeps as bytes instead of JSON text:
 * file uploads, and JSON too large for the entry itself (pictures sent as
 * text). The bytes go to the cloud before the entry (POST
 * /api/offline/pc-sync/files) and are read back here for the replay.
 */
import { Readable } from "node:stream";
import type { Request } from "express";
import { PHASE9_ATTACHMENT_MAX_BYTES } from "../../edge/attachmentEnvelope.mjs";
import type { Phase9FactoryBodyFile } from "../../edge/factoryRequestEnvelope.mjs";
import { sha256Hex } from "../../lib/sha256";
import { collectLocalIds, translateLocalIds } from "../factoryReplay/factoryRowCanonical";

const REQUEST_CUT_OFF = "OFFLINE_PC_LOCAL_REQUEST_CUT_OFF";

/** JSON longer than this travels as bytes. */
const INLINE_JSON_MAX = 1_000_000;

export interface KeptBody {
  bytes: Buffer;
  contentType: string;
}

export class RequestBodyTooLarge extends Error {
  constructor() {
    super("OFFLINE_PC_LOCAL_FILE_TOO_LARGE");
    this.name = "RequestBodyTooLarge";
  }
}

const isMultipart = (contentType: string) => /^multipart\/form-data\s*;/i.test(contentType);
const isJson = (contentType: string) => /^application\/([\w.-]+\+)?json\b/i.test(contentType);

const formOf = (kept: KeptBody) =>
  new Response(new Uint8Array(kept.bytes), { headers: { "content-type": kept.contentType } }).formData();

/** A text field's value: the object or list it holds as JSON, else its text. */
function fieldValue(text: string): unknown {
  if (!/^\s*[[{]/.test(text)) return text;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

/**
 * Reads a file upload whole, then lets the route read it as if it just
 * arrived. Null for a request whose body is already parsed (JSON) or empty.
 */
export async function keepUploadBody(req: Request): Promise<KeptBody | null> {
  const contentType = String(req.headers["content-type"] ?? "");
  if (!contentType || isJson(contentType) || req.readableEnded) return null;
  if (Number(req.headers["content-length"] ?? 0) > PHASE9_ATTACHMENT_MAX_BYTES) throw new RequestBodyTooLarge();
  const chunks: Buffer[] = [];
  let size = 0;
  await new Promise<void>((resolve, reject) => {
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size <= PHASE9_ATTACHMENT_MAX_BYTES) chunks.push(chunk);
    });
    req.once("end", resolve);
    req.once("error", reject);
    req.once("aborted", () => reject(new Error(REQUEST_CUT_OFF)));
  });
  if (size > PHASE9_ATTACHMENT_MAX_BYTES) throw new RequestBodyTooLarge();
  if (!size) return null;
  const bytes = Buffer.concat(chunks);
  const again = Readable.from([bytes]);
  req.pipe = ((destination: NodeJS.WritableStream) => again.pipe(destination)) as typeof req.pipe;
  req.unpipe = ((destination?: NodeJS.WritableStream) => {
    again.unpipe(destination);
    return req;
  }) as typeof req.unpipe;
  return { bytes, contentType };
}

/** A JSON body too large for the entry, as bytes. */
export function largeJsonBody(bodyJson: string): KeptBody | null {
  if (bodyJson.length <= INLINE_JSON_MAX) return null;
  const bytes = Buffer.from(bodyJson, "utf8");
  if (bytes.length > PHASE9_ATTACHMENT_MAX_BYTES) throw new RequestBodyTooLarge();
  return { bytes, contentType: "application/json" };
}

export function describeBody(kept: KeptBody): Phase9FactoryBodyFile {
  return { contentType: kept.contentType, sha256: sha256Hex(kept.bytes), size: kept.bytes.length };
}

/** Every PC id the kept body names in its text fields or JSON. */
export async function localIdsInBody(kept: KeptBody): Promise<Set<number>> {
  if (isJson(kept.contentType)) return collectLocalIds(JSON.parse(kept.bytes.toString("utf8")) as unknown);
  if (!isMultipart(kept.contentType)) return new Set();
  const named = new Set<number>();
  for (const value of (await formOf(kept)).values()) {
    if (typeof value === "string") collectLocalIds(fieldValue(value), named);
  }
  return named;
}

/** The body as replayed: the PC's ids in it replaced by the cloud's. */
export async function translateBody(kept: KeptBody, map: ReadonlyMap<number, number>): Promise<KeptBody> {
  if (isJson(kept.contentType)) {
    const translated = translateLocalIds(JSON.parse(kept.bytes.toString("utf8")) as unknown, map);
    return { bytes: Buffer.from(JSON.stringify(translated), "utf8"), contentType: kept.contentType };
  }
  if (!isMultipart(kept.contentType) || !map.size) return kept;
  const form = new FormData();
  for (const [name, value] of (await formOf(kept)).entries()) {
    if (typeof value !== "string") {
      form.append(name, value, value.name);
      continue;
    }
    const before = fieldValue(value);
    const after = translateLocalIds(before, map);
    const same = JSON.stringify(after) === JSON.stringify(before);
    form.append(name, same ? value : typeof after === "string" ? after : JSON.stringify(after));
  }
  const rebuilt = new Response(form);
  return {
    bytes: Buffer.from(await rebuilt.arrayBuffer()),
    contentType: String(rebuilt.headers.get("content-type")),
  };
}
