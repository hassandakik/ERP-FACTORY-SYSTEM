// Extracted from ./propertiesCutoverAuditRoutes.ts
import { once } from "node:events";
import type { Response } from "express";
import { canonicalAuditChunks } from "../../services/intercompany/cutoverAuditJson";
import { checkpointCutoverAudit, withCutoverAuditRequest } from "../../services/intercompany/cutoverAuditResources";

/** Hold the admission slot through the actual read and response, including
 * backpressure. Disconnects cancel at collection checkpoints, not by
 * pretending the original database work has already finished. */
export async function runAuditRequest<T>(res: Response, operation: (signal: AbortSignal) => Promise<T>) {
  const controller = new AbortController();
  const closed = () => {
    if (!res.writableFinished) controller.abort();
  };
  res.once("close", closed);
  if (res.destroyed) controller.abort();
  try {
    return await withCutoverAuditRequest(controller.signal, () => operation(controller.signal));
  } finally {
    res.off("close", closed);
  }
}

export async function sendAuditResult(res: Response, result: unknown, signal: AbortSignal) {
  checkpointCutoverAudit();
  res.set("Cache-Control", "no-store");
  res.set("Content-Type", "application/json; charset=utf-8");
  let chunks = 0;
  for (const chunk of canonicalAuditChunks(result)) {
    if (!res.write(chunk)) await once(res, "drain", { signal });
    if (++chunks % 16 === 0) {
      await new Promise<void>((resolve) => setImmediate(resolve));
      checkpointCutoverAudit();
    }
  }
  checkpointCutoverAudit();
  res.end();
  if (!res.writableFinished) await once(res, "finish", { signal });
  return res;
}
