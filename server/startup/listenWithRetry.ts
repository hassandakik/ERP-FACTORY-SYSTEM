/**
 * Port listening and graceful shutdown wiring.
 *
 * Opens the listening port once migrations have completed, retries after a
 * zombie EADDRINUSE holder is killed, and closes the DB pool on shutdown so
 * zero-downtime deploys don't leave zombie connections. The pool closes only
 * after in-flight requests drain (see registerGracefulShutdown).
 */
import { execSync } from "node:child_process";
import type { Server } from "node:http";
import { pool } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { logger } from "../lib/logger";
import { flushRemoteSupportCommandAudits } from "../services/remoteSupportCommandAuditQueue";
import { stopStockTransferOrderWaWorkers } from "./stockTransferOrderWaWorkers";
import { closeWS } from "../wsServer";
import { stopCompanyFxRateCacheRelay } from "../services/accounting/invalidateCompanyFxRateCaches";
import { stopReadMicrocacheCoordinator } from "../routes/performance/readMicrocache";
import { log } from "../vite";
import { pcLocalReadOnly } from "../offline/pcLocal/localReadOnlyGuard";
import { voidAsync } from "@shared/voidAsync";

export function listenWithRetry(server: Server, port: number, onListening: () => void): void {
  // Called only after migrations have completed (see startServer below).
  const doListen = () => {
    // A PC's local copy (desktop app) answers only on that PC.
    const host = pcLocalReadOnly() ? "127.0.0.1" : "0.0.0.0";
    server.listen({ port, host, reusePort: true }, () => {
      log(`serving on port ${port}`);
      onListening();
    });
  };

  server.on("error", (err: Error & { code?: string }) => {
    if (err.code === "EADDRINUSE") {
      logger.warn(`Port ${port} in use — killing zombie process and retrying...`);
      try {
        execSync(`fuser -k ${port}/tcp`, { stdio: "ignore" });
      } catch {
        // Failure here is non-fatal and the surrounding flow continues deliberately.
      }
      setTimeout(() => {
        server.removeAllListeners("error");
        server.on("error", (e) => {
          logger.error("Server error:", { error: e });
        });
        doListen();
      }, 600);
    } else {
      logger.error("Server error:", { error: err });
    }
  });

  doListen();
}

type ShutdownHookRegistry = (name: string, hook: () => Promise<void>) => void;

// pool.end() waits for every checked-out client. Past this bound shutdown goes
// on without it, so a client that is never released cannot hang the process.
const POOL_END_TIMEOUT_MS = 10_000;

/**
 * The LISTEN/NOTIFY relays each hold a pool client for the life of the
 * process; pool.end() would wait on them forever, so they stop first.
 */
const LISTENER_SHUTDOWN_STEPS: ReadonlyArray<[name: string, stop: () => Promise<void>]> = [
  ["websocket relay", closeWS],
  ["FX rate cache relay", stopCompanyFxRateCacheRelay],
  ["read microcache listener", stopReadMicrocacheCoordinator],
];

async function endPoolWithin(timeoutMs: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timedOut = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), timeoutMs);
    timer.unref();
  });
  try {
    const outcome = await Promise.race([pool.end().then(() => "closed" as const), timedOut]);
    if (outcome === "closed") logger.info("[Shutdown] DB pool closed cleanly.");
    else logger.warn("[Shutdown] DB pool did not close in time; continuing shutdown.", { timeoutMs });
  } finally {
    clearTimeout(timer);
  }
}

/** Stop background work and close the DB pool. Runs once requests have drained. */
async function closeBackgroundWorkAndPool(): Promise<void> {
  // No background sweep may start against a pool that is being closed.
  stopStockTransferOrderWaWorkers();
  try {
    // Remote-support command audits are batched off the request path, so a
    // pending batch must land before the pool goes away.
    await flushRemoteSupportCommandAudits();
  } catch (e: unknown) {
    logger.warn("[Shutdown] remote support audit flush error:", { error: getErrorMessage(e) });
  }
  for (const [name, stop] of LISTENER_SHUTDOWN_STEPS) {
    try {
      await stop();
    } catch (e: unknown) {
      logger.warn(`[Shutdown] ${name} stop error:`, { error: getErrorMessage(e) });
    }
  }
  try {
    await endPoolWithin(POOL_END_TIMEOUT_MS);
  } catch (e: unknown) {
    logger.warn("[Shutdown] DB pool close error:", { error: getErrorMessage(e) });
  }
}

export function registerGracefulShutdown(): void {
  // Production loads server/runtimeLifecycleGuard.mjs, which owns SIGTERM and
  // SIGINT: it drains HTTP requests first and then runs this cleanup. Closing
  // the pool from a second signal handler would cut off those requests.
  const registerHook = (globalThis as { __erpRegisterShutdownHook?: ShutdownHookRegistry }).__erpRegisterShutdownHook;
  if (typeof registerHook === "function") {
    registerHook("background-work-and-db-pool", closeBackgroundWorkAndPool);
    return;
  }
  // Without the lifecycle guard (development entry points, tests) keep a
  // direct handler so the pool still closes.
  const shutdown = async (signal: string) => {
    logger.info(`[Shutdown] ${signal} received — closing DB pool...`);
    await closeBackgroundWorkAndPool();
    process.exit(0);
  };
  process.on(
    "SIGTERM",
    voidAsync(() => shutdown("SIGTERM"))
  );
  process.on(
    "SIGINT",
    voidAsync(() => shutdown("SIGINT"))
  );
}
