/**
 * Per-username sign-in failure counter. The address limiter on
 * POST /api/auth/login stops one client hammering the endpoint; this stops a
 * distributed guess against one account, which the address limiter cannot see.
 *
 * Unknown usernames are counted exactly like real ones so the lock itself
 * does not reveal which usernames exist. A successful sign-in clears the
 * count. State is per process: a restart or a second instance starts fresh,
 * which still caps a guesser at a few attempts per window per instance.
 */
export interface LoginFailureLockoutOptions {
  maxFailures: number;
  windowMs: number;
  lockMs: number;
  maxTrackedUsernames?: number;
  now?: () => number;
}

interface FailureEntry {
  failures: number;
  windowStartedAt: number;
  lockedUntil: number;
}

export interface LoginFailureLockout {
  /** Milliseconds left on the account's lock, or 0 when it may try to sign in. */
  remainingLockMs(username: string): number;
  recordFailure(username: string): void;
  recordSuccess(username: string): void;
}

export const LOGIN_LOCKOUT_MAX_FAILURES = 10;
export const LOGIN_LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LOCKOUT_DURATION_MS = 15 * 60 * 1000;

function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function createLoginFailureLockout(options: LoginFailureLockoutOptions): LoginFailureLockout {
  const now = options.now ?? Date.now;
  const maxTracked = options.maxTrackedUsernames ?? 10_000;
  const entries = new Map<string, FailureEntry>();

  const isExpired = (entry: FailureEntry, at: number) =>
    entry.lockedUntil <= at && at - entry.windowStartedAt >= options.windowMs;

  const prune = (at: number) => {
    for (const [key, entry] of entries) if (isExpired(entry, at)) entries.delete(key);
    // Still full of live entries: drop the oldest windows rather than grow without bound.
    while (entries.size >= maxTracked) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
  };

  return {
    remainingLockMs(username) {
      const entry = entries.get(normalizeUsername(username));
      if (!entry) return 0;
      return Math.max(0, entry.lockedUntil - now());
    },
    recordFailure(username) {
      const key = normalizeUsername(username);
      const at = now();
      let entry = entries.get(key);
      if (!entry || at - entry.windowStartedAt >= options.windowMs) {
        if (!entry && entries.size >= maxTracked) prune(at);
        entry = { failures: 0, windowStartedAt: at, lockedUntil: entry?.lockedUntil ?? 0 };
        entries.set(key, entry);
      }
      entry.failures += 1;
      if (entry.failures >= options.maxFailures) {
        entry.lockedUntil = at + options.lockMs;
        entry.failures = 0;
        entry.windowStartedAt = at;
      }
    },
    recordSuccess(username) {
      entries.delete(normalizeUsername(username));
    },
  };
}

export const loginFailureLockout = createLoginFailureLockout({
  maxFailures: LOGIN_LOCKOUT_MAX_FAILURES,
  windowMs: LOGIN_LOCKOUT_WINDOW_MS,
  lockMs: LOGIN_LOCKOUT_DURATION_MS,
});
