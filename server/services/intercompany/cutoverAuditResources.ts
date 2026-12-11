import { AsyncLocalStorage } from "node:async_hooks";
import process from "node:process";

const MIB = 1024 * 1024;
const MIN_LIMIT_BYTES = 1024 * MIB;
const START_HEADROOM_BYTES = 512 * MIB;
const COLLECTION_HEADROOM_BYTES = 192 * MIB;

type Memory = { limit: number; available: number; rss: number };
type Stage = "start" | "collect";

export class CutoverAuditResourceError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
    this.name = "CutoverAuditResourceError";
  }
}

/** Use the OS/container constraint, not host RAM or a fixed V8 heap threshold. */
export function assertCutoverAuditCapacity(memory: Memory, stage: Stage) {
  const constrained = Number.isFinite(memory.limit) && memory.limit > 0;
  const available = Math.min(memory.available, constrained ? Math.max(0, memory.limit - memory.rss) : Infinity);
  const required = stage === "start" ? START_HEADROOM_BYTES : COLLECTION_HEADROOM_BYTES;
  if ((constrained && memory.limit < MIN_LIMIT_BYTES) || !Number.isFinite(available) || available < required) {
    throw new CutoverAuditResourceError(503, "CUTOVER_AUDIT_MEMORY", "Full historical audit needs more server memory. Use an isolated test service with at least 1 GiB RAM (2 GiB recommended) and sufficient free memory. No partial baseline or posting was committed.");
  }
}

function currentMemory(): Memory {
  return { limit: process.constrainedMemory(), available: process.availableMemory(), rss: process.memoryUsage.rss() };
}

const requestScope = new AsyncLocalStorage<{ signal: AbortSignal; readMemory: () => Memory }>();
let running = false;

/** One full audit per process. Do not release the slot on HTTP disconnect: the
 * database transaction may still be unwinding. Direct disposable CLI runs are
 * unaffected. A failed check throws out of the read-only transaction. */
export async function withCutoverAuditRequest<T>(
  signal: AbortSignal,
  operation: () => Promise<T>,
  readMemory = currentMemory
): Promise<T> {
  if (running) throw new CutoverAuditResourceError(429, "CUTOVER_AUDIT_BUSY", "Another historical audit is still running. Retry after it finishes.");
  if (signal.aborted) throw new CutoverAuditResourceError(408, "CUTOVER_AUDIT_CANCELLED", "Historical audit request was cancelled.");
  assertCutoverAuditCapacity(readMemory(), "start");
  running = true;
  try {
    return await requestScope.run({ signal, readMemory }, operation);
  } finally {
    running = false;
  }
}

export function checkpointCutoverAudit() {
  const scope = requestScope.getStore();
  if (!scope) return;
  if (scope.signal.aborted) throw new CutoverAuditResourceError(408, "CUTOVER_AUDIT_CANCELLED", "Historical audit request was cancelled.");
  assertCutoverAuditCapacity(scope.readMemory(), "collect");
}
