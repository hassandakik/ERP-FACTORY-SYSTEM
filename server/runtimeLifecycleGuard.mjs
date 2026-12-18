import { Server } from "node:http";
import process from "node:process";
import { deploymentRuntimeConfig } from "./deploymentPreflight.mjs";
import { runtimeConsole } from "./runtime/runtimeConsole.mjs";

const FLAG = Symbol.for("erp.runtime-lifecycle-guard");

if (!globalThis[FLAG]) {
  globalThis[FLAG] = true;

  const servers = new Set();
  const originalListen = Server.prototype.listen;
  const originalClose = Server.prototype.close;

  Server.prototype.listen = function trackedListen(...args) {
    servers.add(this);
    this.once("close", () => servers.delete(this));
    return originalListen.apply(this, args);
  };

  Server.prototype.close = function trackedClose(...args) {
    servers.delete(this);
    return originalClose.apply(this, args);
  };

  // ── Runtime snapshot (no secrets, no SQL, no headers) ────────────────────
  function buildRuntimeSnapshot(reason, exitCode, signal) {
    const mem = process.memoryUsage();
    const mb = (b) => Math.round(b / 1024 / 1024);
    const pressure = globalThis.__erpMemoryPressure ?? {};
    const poolSnap =
      typeof globalThis.__erpDatabasePoolSnapshot === "function"
        ? globalThis.__erpDatabasePoolSnapshot()
        : { totalCount: 0, idleCount: 0, waitingCount: 0 };
    const counters = globalThis.__erpConcurrencyCounters;
    const activeHeavyRequests = counters instanceof Map ? Object.fromEntries(counters) : {};
    return {
      reason,
      exitCode,
      signal: signal ?? null,
      buildVersion: deploymentRuntimeConfig.buildVersion ?? "unknown",
      rssMb: mb(mem.rss),
      heapUsedMb: mb(mem.heapUsed),
      heapTotalMb: mb(mem.heapTotal),
      externalMb: mb(mem.external),
      arrayBuffersMb: mb(mem.arrayBuffers ?? 0),
      pressureLevel: pressure.level ?? "unknown",
      hardSamples: pressure.hardSamples ?? 0,
      dbTotalCount: poolSnap.totalCount ?? 0,
      dbIdleCount: poolSnap.idleCount ?? 0,
      dbWaitingCount: poolSnap.waitingCount ?? 0,
      activeHeavyRequests,
      trackedServers: servers.size,
    };
  }

  // ── Shared graceful shutdown ──────────────────────────────────────────────
  // This is the only SIGTERM/SIGINT path. Cleanup that needs the drained
  // server (stopping workers, flushing audits, closing the DB pool) registers
  // a hook here instead of its own signal handler, so it runs after in-flight
  // requests finish rather than racing them.
  let shuttingDown = false;
  const shutdownHooks = [];
  globalThis.__erpRegisterShutdownHook = (name, hook) => {
    shutdownHooks.push({ name, hook });
  };

  async function runShutdownHooks(reason) {
    for (const { name, hook } of shutdownHooks) {
      try {
        await hook();
      } catch (error) {
        runtimeConsole.error(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            level: "WARN",
            module: "runtime-lifecycle",
            action: "shutdown-hook-failed",
            hook: name,
            reason,
            message: error?.message ?? String(error),
          })
        );
      }
    }
  }

  async function gracefulShutdown(reason, exitCode = 0, signal = null) {
    if (shuttingDown) return;
    shuttingDown = true;
    globalThis.__erpRuntimeShuttingDown = true;

    const snapshot = buildRuntimeSnapshot(reason, exitCode, signal);
    runtimeConsole.log(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: "INFO",
        module: "runtime-lifecycle",
        action: "shutdown-start",
        ...snapshot,
      })
    );

    const timeoutMs = deploymentRuntimeConfig.shutdownGraceMs ?? 25_000;
    const timeout = setTimeout(() => {
      runtimeConsole.error(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: "ERROR",
          module: "runtime-lifecycle",
          action: "shutdown-timeout",
          reason,
          signal,
          timeoutMs,
          buildVersion: deploymentRuntimeConfig.buildVersion ?? "unknown",
        })
      );
      process.exitCode = exitCode || 1;
      // Stop waiting on slow requests so the cleanup hooks still run before
      // the platform's hard kill.
      for (const server of draining) server.closeAllConnections?.();
    }, timeoutMs);
    timeout.unref();

    // Close tracked HTTP servers (drains in-flight requests up to the grace period).
    const draining = [...servers];
    await Promise.allSettled(
      draining.map(
        (server) =>
          new Promise((resolve) => {
            server.closeIdleConnections?.();
            server.close((error) => resolve(error));
          })
      )
    );

    clearTimeout(timeout);
    await runShutdownHooks(reason);
    runtimeConsole.log(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: "INFO",
        module: "runtime-lifecycle",
        action: "shutdown-complete",
        reason,
        exitCode,
        buildVersion: deploymentRuntimeConfig.buildVersion ?? "unknown",
      })
    );

    process.exitCode = process.exitCode || exitCode;
    // Leave a moment for logs to flush, then exit even if a stray timer or
    // socket would keep the process alive until the platform kills it.
    setTimeout(() => process.exit(process.exitCode ?? exitCode), 1_000).unref();
  }

  // Exposed for runtimeMemoryGuard.mjs and any other module that needs a
  // controlled shutdown.  Signature: (reason: string, exitCode?: number, signal?: string|null)
  globalThis.__erpRequestGracefulShutdown = gracefulShutdown;

  // ── Signal handlers ───────────────────────────────────────────────────────
  process.prependListener("SIGTERM", () => void gracefulShutdown("SIGTERM", 0, "SIGTERM"));
  process.prependListener("SIGINT", () => void gracefulShutdown("SIGINT", 0, "SIGINT"));

  // ── Process-level error handlers ──────────────────────────────────────────
  // Log + request graceful shutdown; never continue after an uncaught error.

  process.on("uncaughtException", (err) => {
    const safe = {
      name: err?.name ?? "UnknownError",
      message: err?.message ?? String(err),
      stack: (err?.stack ?? "").slice(0, 2000),
    };
    const snapshot = buildRuntimeSnapshot("uncaughtException", 1, null);
    runtimeConsole.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: "FATAL",
        module: "runtime-lifecycle",
        action: "uncaught-exception",
        error: safe,
        ...snapshot,
      })
    );
    void gracefulShutdown("uncaughtException", 1, null);
  });

  process.on("unhandledRejection", (reason) => {
    const err = reason instanceof Error ? reason : new Error(String(reason));
    const safe = {
      name: err?.name ?? "UnhandledRejection",
      message: err?.message ?? String(reason),
      stack: (err?.stack ?? "").slice(0, 2000),
    };
    const snapshot = buildRuntimeSnapshot("unhandledRejection", 1, null);
    runtimeConsole.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: "FATAL",
        module: "runtime-lifecycle",
        action: "unhandled-rejection",
        error: safe,
        ...snapshot,
      })
    );
    void gracefulShutdown("unhandledRejection", 1, null);
  });

  process.on("beforeExit", () => {
    for (const server of servers) server.closeIdleConnections?.();
  });
}
