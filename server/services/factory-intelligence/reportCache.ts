/**
 * Short-lived report results. A report asked for twice at once is calculated once, and only a few run at
 * the same time, so opening several pages cannot take every database connection from daily work.
 */
const TTL_MS = 20_000;
const MAX_ENTRIES = 200;
const MAX_RUNNING = 2;
export const MAX_WAITING = 40;

interface Entry {
  companyId: number;
  expiresAt: number;
  result: Promise<unknown>;
}

const entries = new Map<string, Entry>();
const waiting: (() => void)[] = [];
let running = 0;

export class ReportQueueFullError extends Error {}

async function limited<T>(work: () => Promise<T>): Promise<T> {
  if (running < MAX_RUNNING) running += 1;
  else {
    if (waiting.length >= MAX_WAITING) throw new ReportQueueFullError("Too many reports are being calculated.");
    // The finishing report hands its place over, so `running` is unchanged.
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  }
}

function prune(now: number) {
  for (const [key, entry] of entries) if (entry.expiresAt <= now) entries.delete(key);
  for (const key of entries.keys()) {
    if (entries.size <= MAX_ENTRIES) break;
    entries.delete(key);
  }
}

/** `key` must hold everything the answer depends on: company, reader, visibility, settings and parameters. */
export function cachedReport<T>(companyId: number, key: string, fresh: boolean, work: () => Promise<T>): Promise<T> {
  const now = Date.now();
  prune(now);
  const existing = entries.get(key);
  if (existing && !fresh) return existing.result as Promise<T>;
  const result = limited(work);
  const entry: Entry = { companyId, expiresAt: now + 10 * 60_000, result };
  entries.set(key, entry);
  result.then(
    () => {
      entry.expiresAt = Date.now() + TTL_MS;
    },
    () => {
      if (entries.get(key) === entry) entries.delete(key);
    }
  );
  return result;
}

export function forgetReports(companyId: number) {
  for (const [key, entry] of entries) if (entry.companyId === companyId) entries.delete(key);
}
