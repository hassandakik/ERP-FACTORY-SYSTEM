/**
 * Session locks on the one connection of a pinned scope (pinnedDbClient.ts).
 *
 * A guard that holds `pg_try_advisory_lock` for a whole request unlocks it when
 * the answer was sent. In a pinned scope the request is one transaction, so the
 * lock is taken for that transaction instead: it ends exactly with it, and can
 * never stay behind on a connection that goes back to the pool.
 */
const SESSION_LOCK = /\bpg_(try_)?advisory_lock(_shared)?\s*\(/gi;
const SESSION_UNLOCK = /^\s*SELECT\s+pg_advisory_unlock/i;

const UNLOCKED = ["SELECT true AS pg_advisory_unlock"];

function textOf(first: unknown): unknown {
  return typeof first === "object" && first !== null && "text" in first ? first.text : first;
}

export const isUnlock = (args: unknown[]): boolean => SESSION_UNLOCK.test(String(textOf(args[0])));

/** The statement as it runs in a pinned scope. */
export function withTransactionLocks(args: unknown[]): unknown[] {
  const [first, ...rest] = args;
  const text = textOf(first);
  if (typeof text !== "string" || !/advisory_(un)?lock/i.test(text)) return args;
  if (isUnlock(args)) return UNLOCKED;
  const scoped = text.replace(SESSION_LOCK, "pg_$1advisory_xact_lock$2(");
  return [typeof first === "object" ? { ...first, text: scoped } : scoped, ...rest];
}
