/**
 * Rate limits for the factory edge routes. Direct express-rate-limit
 * constructions (not a wrapper) so static analysis can see them.
 */
import type { RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import type { readFactoryEdgeConfiguration } from "./edgeRuntimePolicy.mjs";

/** LAN identity probe and per-operation status lookups. */
export const edgeStatusRateLimit = rateLimit({
  windowMs: 60_000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ code: "EDGE_STATUS_RATE_LIMITED" }),
});

/** Signed LAN -> cloud staging and receipt queries (batched, a few per minute). */
export const edgeSyncRateLimit = rateLimit({
  windowMs: 60_000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ code: "EDGE_SYNC_RATE_LIMITED" }),
});

/**
 * Each LAN write runs database authority proofs; bound how often one client can
 * trigger them. Mount it directly before the write guard. Reads and cloud-mode
 * traffic are not counted.
 */
export function makeEdgeWriteRateLimit(config: ReturnType<typeof readFactoryEdgeConfiguration>): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => config.mode !== "lan" || ["GET", "HEAD", "OPTIONS"].includes(req.method.toUpperCase()),
    handler: (_req, res) => res.status(429).json({ code: "EDGE_WRITE_RATE_LIMITED" }),
  });
}
