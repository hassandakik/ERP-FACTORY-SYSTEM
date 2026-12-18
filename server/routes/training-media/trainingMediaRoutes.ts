import { fixedRenderIntegrationValue } from "../../config/fixedRenderIntegrationDefaults";
import type { ByteRange, MediaResponsePlan } from "./trainingMediaRange";
/**
 * Authenticated private training-media playback. Only an exact, code-reviewed
 * published object key can be requested. No storage credentials are returned.
 */
import type { Express, Request, Response } from "express";
import { Readable } from "node:stream";
import { byteWindow, parseByteRange, planMediaResponse } from "./trainingMediaRange";
import published from "@shared/publishedTrainingMedia.json";
import {
  MAX_TRAINING_MANIFEST_BYTES,
  TRAINING_MANIFEST_KEY,
  parsePublishedTrainingManifest,
  type PublishedTrainingManifest,
} from "@shared/trainingMediaManifest";
import { requireAuth } from "../../auth";
import {
  OBJECT_KEY,
  canStreamTopic,
  grantCache,
  authenticatedVercelTrainingObjectRequest,
  signedTrainingObjectRequest,
} from "./trainingMediaRoutesHelpers";
export { authenticatedVercelTrainingObjectRequest, signedTrainingObjectRequest } from "./trainingMediaRoutesHelpers";

/** Entries baked into the build: the fallback when no runtime manifest exists. */
const staticRegistry: PublishedTrainingManifest = parsePublishedTrainingManifest(published);
const MANIFEST_TTL_MS = 60_000;
const MANIFEST_RETRY_MS = 15_000;
let cachedRegistry: {
  registry: PublishedTrainingManifest;
  expiresAt: number;
} | null = null;
let registryInFlight: Promise<PublishedTrainingManifest> | null = null;

async function fetchRuntimeManifest(): Promise<PublishedTrainingManifest> {
  const request = await authenticatedVercelTrainingObjectRequest(TRAINING_MANIFEST_KEY);
  if (!request) throw new Error("training_manifest.gateway_unconfigured");
  const upstream = await fetch(request.url, {
    headers: request.headers,
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  // Nothing has been published yet: an empty library, not an error.
  if (upstream.status === 404) return {};
  if (!upstream.ok) throw new Error("training_manifest.unavailable");
  const text = await upstream.text();
  if (text.length > MAX_TRAINING_MANIFEST_BYTES) throw new Error("training_manifest.too_large");
  return parsePublishedTrainingManifest(JSON.parse(text));
}

/**
 * The nightly audit replaces the manifest in private storage, so the server
 * re-reads it about once a minute instead of needing a deploy. A failed read
 * keeps the last good manifest and retries shortly after.
 */
export async function loadPublishedTrainingRegistry(): Promise<PublishedTrainingManifest> {
  if (fixedRenderIntegrationValue("TRAINING_MEDIA_PROVIDER") !== "vercel") return staticRegistry;
  if (cachedRegistry && Date.now() < cachedRegistry.expiresAt) return cachedRegistry.registry;
  if (!registryInFlight) {
    registryInFlight = fetchRuntimeManifest()
      .then((registry) => {
        cachedRegistry = { registry, expiresAt: Date.now() + MANIFEST_TTL_MS };
        return registry;
      })
      .catch(() => {
        const registry = cachedRegistry?.registry ?? staticRegistry;
        cachedRegistry = {
          registry,
          expiresAt: Date.now() + MANIFEST_RETRY_MS,
        };
        return registry;
      })
      .finally(() => {
        registryInFlight = null;
      });
  }
  return registryInFlight;
}

/** Test hook: forget the cached manifest. */
export function resetPublishedTrainingRegistryCache(): void {
  cachedRegistry = null;
  registryInFlight = null;
  grantCache.clear();
}
const TOPIC_ID = /^[a-z0-9-]{1,80}$/;

async function streamMedia(req: Request, res: Response, kind: "video" | "captions" | "screenshot") {
  const topic = String(req.params.topic || "");
  const registry = await loadPublishedTrainingRegistry();
  if (!TOPIC_ID.test(topic) || !Object.prototype.hasOwnProperty.call(registry, topic)) {
    res.status(404).json({ message: "Training media not published" });
    return;
  }
  try {
    if (!(await canStreamTopic(req, topic, registry[topic]?.route))) {
      res.status(403).json({ message: "Training page access is required" });
      return;
    }
  } catch {
    res.status(503).json({ message: "Training access could not be verified" });
    return;
  }
  const key = readMediaKey(registry, topic, kind);
  if (!key) {
    res.status(404).json({ message: "Training media not published" });
    return;
  }
  const rawRange = req.headers.range;
  const range = rawRange ? parseByteRange(rawRange) : null;
  if (invalidRange(rawRange, kind, range)) {
    res.status(416).end();
    return;
  }
  const request =
    fixedRenderIntegrationValue("TRAINING_MEDIA_PROVIDER") === "vercel"
      ? await authenticatedVercelTrainingObjectRequest(key, range?.header)
      : signedTrainingObjectRequest(key, range?.header);
  if (!request) {
    res.status(503).json({ message: "Training media storage is not configured" });
    return;
  }
  try {
    const upstream = await fetch(request.url, {
      headers: request.headers,
      redirect: "error",
      signal: AbortSignal.timeout(300_000),
    });
    if (upstream.status === 416 && range) {
      const total = /\/(\d+)$/.exec(upstream.headers.get("content-range") || "")?.[1];
      await upstream.body?.cancel().catch(() => undefined);
      if (total) res.setHeader("Content-Range", "bytes */" + total);
      res.status(416).end();
      return;
    }
    if (![200, 206].includes(upstream.status) || !upstream.body) {
      res.status(upstream.status === 404 ? 404 : 502).json({ message: "Training media temporarily unavailable" });
      return;
    }
    // Whole-file reads (captions, screenshots, non-range players) stream as-is
    // when storage omits the length; byte ranges must always be exact.
    const plan = selectResponsePlan(range, upstream);
    if (!plan) {
      await upstream.body.cancel().catch(() => undefined);
      res.status(502).json({ message: "Training media temporarily unavailable" });
      return;
    }
    sendMedia(res, plan, kind, key, upstream);
  } catch {
    respondToFailure(res);
  }
}

/**
 * Published topics this user may open in the active company. The same page
 * check guards playback, so the listing never advertises a video the user
 * would be refused.
 */
async function listPublished(req: Request, res: Response) {
  const registry = await loadPublishedTrainingRegistry();
  const topics: Record<string, unknown> = {};
  for (const [topic, entry] of Object.entries(registry)) {
    try {
      if (!(await canStreamTopic(req, topic, entry.route))) continue;
    } catch {
      continue;
    }
    topics[topic] = {
      guideSteps: entry.guideSteps ?? [],
      captions: Boolean(entry.captionsKey),
      screenshot: Boolean(entry.screenshotKey),
      sourceSha: entry.sourceSha ?? null,
      publishedAt: entry.publishedAt ?? null,
      durationSeconds: entry.durationSeconds ?? null,
      route: entry.route ?? null,
    };
  }
  res.setHeader("Cache-Control", "private, max-age=60");
  res.setHeader("Vary", "Cookie");
  res.json({
    provider: fixedRenderIntegrationValue("TRAINING_MEDIA_PROVIDER") === "vercel" ? "vercel" : "static",
    topics,
  });
}

export function registerTrainingMediaRoutes(app: Express): void {
  app.get("/api/training/media", requireAuth, (req, res) => {
    void listPublished(req, res);
  });
  app.get("/api/training/media/:topic", requireAuth, (req, res) => {
    void streamMedia(req, res, "video");
  });
  app.get("/api/training/media/:topic/captions", requireAuth, (req, res) => {
    void streamMedia(req, res, "captions");
  });
  app.get("/api/training/media/:topic/screenshot", requireAuth, (req, res) => {
    void streamMedia(req, res, "screenshot");
  });
}

function respondToFailure(res: Response) {
  if (!res.headersSent) res.status(502).json({ message: "Training media temporarily unavailable" });
  else res.end();
}

function sendMedia(
  res: Response,
  plan: MediaResponsePlan,
  kind: "video" | "captions" | "screenshot",
  key: string,
  upstream: globalThis.Response
) {
  res.status(plan.status);
  res.setHeader(
    "Content-Type",
    kind === "video"
      ? key.endsWith(".mp4")
        ? "video/mp4"
        : "video/webm"
      : kind === "captions"
        ? "text/vtt; charset=utf-8"
        : "image/png"
  );
  res.setHeader("Cache-Control", "private, max-age=300");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Accept-Ranges", "bytes");
  if (plan.length >= 0) res.setHeader("Content-Length", String(plan.length));
  if (plan.contentRange) res.setHeader("Content-Range", plan.contentRange);
  const body = Readable.fromWeb(upstream.body as import("node:stream/web").ReadableStream);
  const source = plan.skip > 0 || plan.trim ? body.pipe(byteWindow(plan.skip, plan.length)) : body;
  if (source !== body) body.on("error", (error) => source.destroy(error));
  source.on("error", () => {
    if (!res.headersSent) res.status(502);
    res.destroy();
  });
  res.on("close", () => source.destroy());
  source.pipe(res);
}

function selectResponsePlan(range: ByteRange | null, upstream: globalThis.Response) {
  const plan =
    planMediaResponse(range, upstream.status, upstream.headers) ??
    (!range && upstream.status === 200 ? { status: 200, length: -1, skip: 0, trim: false } : null);
  return plan;
}

function invalidRange(
  rawRange: string | undefined,
  kind: "video" | "captions" | "screenshot",
  range: ByteRange | null
) {
  return rawRange && (kind !== "video" || !range);
}

function invalidMediaKey(key: string, kind: "video" | "captions" | "screenshot") {
  return (
    !OBJECT_KEY.test(key) ||
    !(kind === "video"
      ? key.endsWith(".mp4") || key.endsWith(".webm")
      : key.endsWith(kind === "captions" ? ".vtt" : ".png"))
  );
}

function readMediaKey(registry: PublishedTrainingManifest, topic: string, kind: "video" | "captions" | "screenshot") {
  const entry = registry[topic];
  const key = kind === "video" ? entry.videoKey : kind === "captions" ? entry.captionsKey : entry.screenshotKey;
  return key && !invalidMediaKey(key, kind) ? key : undefined;
}
