// Extracted from ./exportBuffer.mjs
import { mkdir, readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { runtimeConsole } from "./runtimeConsole.mjs";

const EXPORT_MARKER_KEY = Symbol.for("erp.export-buffer-bridge.marker");

export const parsePositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export function createSharedExportSlot({ coordinatorState, slotContext, maxConcurrent, maxQueue, waitTimeoutMs }) {
  function dispatchCoordinator() {
    while (coordinatorState.active < maxConcurrent() && coordinatorState.queue.length > 0) {
      const entry = coordinatorState.queue.shift();
      clearTimeout(entry.timeout);
      coordinatorState.active += 1;
      let released = false;
      entry.resolve(() => {
        if (released) return;
        released = true;
        coordinatorState.active = Math.max(0, coordinatorState.active - 1);
        dispatchCoordinator();
      });
    }
  }

  function acquireSlot(label) {
    if (coordinatorState.queue.length >= maxQueue() && coordinatorState.active >= maxConcurrent()) {
      return Promise.reject(
        new Error(
          `Export capacity reached (${coordinatorState.active} active, ${coordinatorState.queue.length} queued). Try again after the current export finishes.`
        )
      );
    }

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        const index = coordinatorState.queue.findIndex((entry) => entry.timeout === timeout);
        if (index >= 0) coordinatorState.queue.splice(index, 1);
        reject(
          new Error(`Timed out waiting for export capacity after ${Math.round(waitTimeoutMs() / 60000)} minutes.`)
        );
      }, waitTimeoutMs());
      timeout.unref?.();
      coordinatorState.queue.push({ label, enqueuedAt: Date.now(), resolve, reject, timeout });
      dispatchCoordinator();
    });
  }

  async function withSharedExportSlot(label, work) {
    if (slotContext.getStore()?.active === true) return work();
    const release = await acquireSlot(label);
    return slotContext.run({ active: true, label }, async () => {
      try {
        return await work();
      } finally {
        release();
      }
    });
  }

  return withSharedExportSlot;
}

export function pathnameOf(req) {
  try {
    return new URL(req?.url || "/", "http://localhost").pathname;
  } catch {
    return req?.url || "/";
  }
}

export function requestTargetOf(store) {
  return `${store?.pathname || ""} ${store?.req?.url || ""}`;
}

export function headerValue(res, name) {
  const value = res?.getHeader?.(name);
  if (Array.isArray(value)) return value.join(",");
  return value == null ? "" : String(value);
}

export function isExcludedDeliveryPath(pathname) {
  // Paths that produce lightweight static template files — bridge overhead is
  // unnecessary and the stream-based write used internally by the bridge fails
  // on ExcelJS 3.x, producing a 0-byte download.
  if (/import-template|export-template|blank-template/i.test(pathname)) return true;
  return /(?:send|email|mail|whatsapp|schedule|scheduled|notification)/i.test(pathname);
}

export function looksLikeWorkbookDownload(store, bridgeDisabled) {
  if (!store || bridgeDisabled || isExcludedDeliveryPath(requestTargetOf(store))) return false;
  const disposition = headerValue(store.res, "Content-Disposition").toLowerCase();
  const contentType = headerValue(store.res, "Content-Type").toLowerCase();
  const attachmentWorkbook =
    disposition.includes("attachment") &&
    (contentType.includes("spreadsheetml") || contentType.includes("excel") || disposition.includes(".xlsx"));
  if (attachmentWorkbook) return true;
  return (
    (store.req?.method === "GET" || store.req?.method === "HEAD") &&
    /(?:export|download|excel|xlsx|format=(?:excel|xlsx))/i.test(requestTargetOf(store))
  );
}

export function looksLikeChunkDownload(store, bridgeDisabled) {
  if (!store || bridgeDisabled || isExcludedDeliveryPath(requestTargetOf(store))) return false;
  const disposition = headerValue(store.res, "Content-Disposition").toLowerCase();
  const contentType = headerValue(store.res, "Content-Type").toLowerCase();
  const attachmentChunk =
    disposition.includes("attachment") &&
    (contentType.includes("application/pdf") ||
      contentType.includes("application/zip") ||
      contentType.includes("application/x-zip") ||
      (contentType.includes("application/octet-stream") && /\.(?:pdf|zip)(?:"|$)/i.test(disposition)));
  if (attachmentChunk) return true;
  return (
    (store.req?.method === "GET" || store.req?.method === "HEAD") &&
    /(?:export|download|pdf|zip|format=(?:pdf|zip))/i.test(requestTargetOf(store))
  );
}

export function createMarker(payload) {
  const marker = Buffer.alloc(0);
  Object.defineProperty(marker, EXPORT_MARKER_KEY, {
    configurable: false,
    enumerable: false,
    writable: false,
    value: payload,
  });
  return marker;
}

export function markerPayload(value) {
  return value && typeof value === "object" ? value[EXPORT_MARKER_KEY] : undefined;
}

export function installBufferFromBridge(BRIDGE_FLAG) {
  const originalBufferFrom = Buffer.from;
  if (!Buffer.from[BRIDGE_FLAG]) {
    const bridgedBufferFrom = function exportMarkerBufferFrom(value, ...args) {
      const payload = markerPayload(value);
      if (payload) return createMarker(payload);
      return originalBufferFrom.call(Buffer, value, ...args);
    };
    Object.defineProperty(bridgedBufferFrom, BRIDGE_FLAG, { value: true });
    Buffer.from = bridgedBufferFrom;
  }
}

export async function cleanupStaleFiles(tempRoot, staleFileMaxAgeMs) {
  try {
    await mkdir(tempRoot, { recursive: true });
    const entries = await readdir(tempRoot, { withFileTypes: true });
    const cutoff = Date.now() - staleFileMaxAgeMs;
    // Keep cleanup deliberately low-pressure. A crash can leave many export
    // files behind; processing them sequentially avoids turning recovery into
    // a burst of filesystem promises and temporary allocations.
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const filePath = path.join(tempRoot, entry.name);
      try {
        const info = await stat(filePath);
        if (info.mtimeMs < cutoff) await unlink(filePath);
      } catch {
        // Best-effort cleanup only.
      }
    }
  } catch (error) {
    runtimeConsole.warn("[ExportBufferBridge] stale-file cleanup failed", error?.message || error);
  }
}

export function waitForDrain(res) {
  return new Promise((resolve, reject) => {
    const onDrain = () => finish(resolve);
    const onClose = () => finish(() => reject(new Error("Export response closed before drain")));
    const onError = (error) => finish(() => reject(error));
    const finish = (done) => {
      res.off("drain", onDrain);
      res.off("close", onClose);
      res.off("error", onError);
      done();
    };
    res.once("drain", onDrain);
    res.once("close", onClose);
    res.once("error", onError);
  });
}

export function logBridgeEnabled({ tempRoot, chunkBridgeThreshold, bridgeDisabled }) {
  runtimeConsole.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "INFO",
      message: "Legacy export buffer bridge enabled",
      module: "export-buffer-bridge",
      action: "startup",
      tempRoot,
      chunkBridgeThreshold,
      bridgeDisabled,
    })
  );
}
