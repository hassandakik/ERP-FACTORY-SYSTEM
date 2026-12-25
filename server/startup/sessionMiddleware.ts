/**
 * Express session middleware construction.
 *
 * Builds the session config (cookie policy, SameSite, rolling expiry), swaps
 * in the PostgreSQL session store when a database is configured, and returns
 * the ready-to-use session middleware. The store updates a session row's
 * expiry at most once a minute (sessionTouchThrottle.ts) and uses the main
 * pool's statement, lock and idle-in-transaction limits.
 */
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { randomBytes } from "crypto";
import type { RequestHandler } from "express";
import { buildPoolConnectionOptions, readDatabaseRuntimeConfig } from "../lib/databaseConfig";
import { resolveDatabaseSsl } from "../lib/databaseSsl.mjs";
import { logger } from "../lib/logger";
import { SESSION_COOKIE_NAME } from "../services/security/sessionCookiePolicy";
import { guardCompanySelectionWrites } from "../services/security/sessionCompanyWriteGuard";
import { pcLocalReadOnly } from "../offline/pcLocal/localReadOnlyGuard";
import { throttleSessionTouch } from "./sessionTouchThrottle";

// Held by server/index.ts so the WebSocket upgrade can resolve the same session
// and learn which company a socket belongs to; see setupWS.
export function buildSessionMiddleware(): RequestHandler {
  const { cookie, ...config } = buildSessionConfig();
  return session({ ...config, cookie: { ...cookie, secure: sessionCookieSecure() } });
}

/**
 * Deployed servers always send the session cookie with `Secure`. A development
 * server and a PC's local copy (desktop app, plain http on 127.0.0.1) use "auto":
 * the cookie is `Secure` whenever the request came over https, and only a plain
 * http request, which could never return a secure cookie, gets one without it.
 */
export function sessionCookieSecure(): true | "auto" {
  if (pcLocalReadOnly()) return "auto";
  const deployed =
    process.env.NODE_ENV === "production" || !!process.env.REPL_ID || process.env.CAPACITOR_ENABLED === "true";
  return deployed ? true : "auto";
}

/** The session options, including the PostgreSQL store when a database is configured. */
export function buildSessionConfig(): session.SessionOptions {
  // Session middleware
  const PgSession = connectPgSimple(session);

  if (!process.env.SESSION_SECRET) {
    logger.error("CRITICAL: SESSION_SECRET environment variable is not set!");
    logger.error("Please set a strong, random SESSION_SECRET for production security.");
    if (process.env.NODE_ENV === "production") {
      process.exit(1);
    }
  }

  const sessionConfig: session.SessionOptions = {
    name: SESSION_COOKIE_NAME,
    secret: process.env.SESSION_SECRET || randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      secure: sessionCookieSecure(),
      httpOnly: true,
      maxAge: 24 * 60 * 60 * 1000, // 24 hours
      path: "/",
      // SameSite=None is required for Capacitor WebView cross-origin requests.
      // Origin guard + CSRF token remain primary CSRF protection.
      // Set CAPACITOR_ENABLED=true on the server used by the Capacitor app.
      sameSite: process.env.CAPACITOR_ENABLED === "true" ? "none" : "lax",
    },
  };

  // Use PostgreSQL session store when a database is available
  // This ensures sessions persist across server restarts
  if (process.env.DATABASE_URL || process.env.PGHOST) {
    const connectionString =
      process.env.DATABASE_URL ||
      `postgresql://${process.env.PGUSER}:${process.env.PGPASSWORD}@${process.env.PGHOST}:${process.env.PGPORT}/${process.env.PGDATABASE}`;

    // Match SSL configuration with main database connection
    const isLocalReplitDB = process.env.PGHOST === "helium";
    const sslExplicitlyDisabled = process.env.PGSSLMODE === "disable";
    const requiresSSL = !isLocalReplitDB && !sslExplicitlyDisabled;

    sessionConfig.store = new PgSession({
      conObject: {
        connectionString,
        ssl: resolveDatabaseSsl(connectionString),
        // Allow a small pool so concurrent session reads don't serialize behind one connection.
        max: Number(process.env.PG_SESSION_POOL_MAX || 3),
        connectionTimeoutMillis: 8000,
        idleTimeoutMillis: 30000,
        // Same statement, lock and idle-in-transaction limits as the main pool.
        options: buildPoolConnectionOptions(readDatabaseRuntimeConfig()),
      },
      // The session table is part of migrations/0001_baseline_schema.sql; the
      // store must never run DDL at runtime.
      createTableIfMissing: false,
    });

    // A request that finishes after a company switch must not write the
    // previous company back over it.
    guardCompanySelectionWrites(sessionConfig.store);
    // rolling: true would otherwise UPDATE the session row after every response.
    throttleSessionTouch(sessionConfig.store);

    logger.info(`✓ PostgreSQL session store configured (SSL: ${requiresSSL ? "enabled" : "disabled"})`);
  }

  return sessionConfig;
}
