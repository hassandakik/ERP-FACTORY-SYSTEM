import type { Request } from "express";
import { logger } from "./logger";

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

/**
 * Today's UTC date (YYYY-MM-DD). For file names, job keys, "as of" defaults and
 * other values nobody picked. For a date a person saves or views, use
 * getClientDate(req); for one a whole company shares, getCompanyBusinessDate.
 */
export function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Returns today's date string (YYYY-MM-DD) in the client's local timezone.
 * Reads the X-Client-Date header sent by the browser (which uses the user's
 * system timezone). Falls back to UTC today if the header is absent.
 *
 * On a write (POST, PUT, PATCH or DELETE) the header is only trusted
 * within one day of the server's UTC date, which covers every real timezone: a
 * browser with a wrong clock, or a forged header, used to date postings and
 * stock movements anywhere in time (audit S-08). A value outside that window is
 * ignored, logged, and today's server date is used instead. A read keeps any
 * valid calendar date: it only sets the caller's own "today" for what it views.
 */
export function getClientDate(req: Request, now: Date = new Date()): string {
  const header = req.headers?.["x-client-date"];
  // A read only changes what the caller sees for its own "today"; the window
  // protects what is written (postings, stock movements, payments).
  if (!WRITE_METHODS.has(String(req.method ?? "").toUpperCase()) && typeof header === "string" && isIsoDate(header)) {
    return header;
  }
  const trusted = getTrustedClientDate(req, now);
  if (typeof header === "string" && header !== trusted) {
    logger.warn("Ignored X-Client-Date outside the trusted window", {
      module: "client-date",
      clientDate: header.slice(0, 32),
      serverDate: trusted,
      path: req.path,
    });
  }
  return trusted;
}

/**
 * Returns "today" (YYYY-MM-DD) as a single company-wide business date, computed
 * from the company's own configured timezone (company_settings.timezone) —
 * never from the requesting browser/user's clock or timezone.
 *
 * This MUST be the source of truth for anything shared company-wide and date-scoped
 * (e.g. "has today's exchange rate been set for this company"), so that two users in
 * different timezones/devices always agree on what date "today" is for that company.
 * Falls back to UTC today if the company has no timezone configured.
 */
export function getCompanyBusinessDate(timezone: string | null | undefined): string {
  if (timezone) {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
    } catch {
      // Invalid timezone string — fall through to UTC.
    }
  }
  return utcToday();
}

/**
 * Client "today" for roles that must not choose their own date (Create Only).
 * The browser's X-Client-Date header is honoured only within one day of the
 * server's UTC date, which covers every real timezone; any other value falls
 * back to the server date so a forged header cannot backdate or postdate.
 */
export function getTrustedClientDate(req: Request, now: Date = new Date()): string {
  const serverToday = now.toISOString().split("T")[0];
  const header = req.headers?.["x-client-date"];
  // isIsoDate also refuses an impossible day, which Date.parse rolls over ("2026-02-30" is 2 March).
  if (typeof header !== "string" || !isIsoDate(header)) return serverToday;
  const headerMs = Date.parse(`${header}T00:00:00Z`);
  const serverMs = Date.parse(`${serverToday}T00:00:00Z`);
  return Math.abs(headerMs - serverMs) <= 86_400_000 ? header : serverToday;
}
