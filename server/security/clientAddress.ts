import type { Request } from "express";
import { ipKeyGenerator } from "express-rate-limit";

/**
 * The caller's address as Express resolves it under the app's `trust proxy`
 * setting (one proxy hop on Render): the right-most X-Forwarded-For entry the
 * trusted proxy appended, never a value the client wrote itself. Reading the
 * left-most X-Forwarded-For entry let any client pick its own throttle bucket
 * and its own audit-log address.
 */
export function clientAddress(req: Request): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}

/** Rate-limit bucket for the caller's address (IPv6 grouped by /56 so one host cannot rotate through its range). */
export function clientAddressRateLimitKey(req: Request): string {
  return `ip:${ipKeyGenerator(clientAddress(req))}`;
}
