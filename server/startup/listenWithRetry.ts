/**
 * Port listening and graceful shutdown wiring.
 *
 * Opens the listening port once migrations have completed, retries after a
 * zombie EADDRINUSE holder is killed, and closes the DB pool on shutdown so
 * zero-downtime deploys don't leave zombie connections. The pool closes only
 * after in-flight requests drain (see registerGracefulShutdown).
 */
import type { Server } from "node:http";
import { pool } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { logger } from "../lib/logger";
import { stopCompanyFxRateCacheRelay } from "../services/accounting/invalidateCompanyFxRateCaches";
import { flushRemoteSupportCommandAudits } from "../services/remoteSupportCommandAuditQueue";
import { closeWS } from "../wsServer";
import { stopListenersThenEndPool } from "./stopListenersThenEndPool";
import { stopStockTransferOrderWaWorkers } from "./stockTransferOrderWaWorkers";
import { log } from "../vite";
import { pcLocalReadOnly } from "../offline/pcLocal/localReadOnlyGuard";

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
        const { execSync } = require("child_process");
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
  // Both LISTEN relays hold a dedicated pool client, and pool.end() waits for
  // every checked-out client, so they must be stopped first or shutdown hangs.
  await stopListenersThenEndPool(
    [
      { name: "FX rate cache relay", stop: stopCompanyFxRateCacheRelay },
      { name: "WebSocket server and realtime relay", stop: closeWS },
    ],
    async () => {
      try {
        await pool.end();
        logger.info("[Shutdown] DB pool closed cleanly.");
      } catch (e: unknown) {
        logger.warn("[Shutdown] DB pool close error:", { error: getErrorMessage(e) });
      }
    },
    (name, error) => logger.warn(`[Shutdown] ${name} stop error:`, { error: getErrorMessage(error) })
  );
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
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}
