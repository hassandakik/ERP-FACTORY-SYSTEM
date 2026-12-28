/** The chat badge polls again by itself, so a stalled read must not raise a page error. */
export const CHAT_BADGE_READ_PATH = "/api/chat/unread-count";

/**
 * Small lists that screens wait on, retried quickly when a read stalls (see
 * `lib/readDeadline.ts`). No imports, so Node's own test runner can load it.
 */
export const LOOKUP_READ_PATHS: ReadonlySet<string> = new Set([
  "/api/ledger-accounts",
  "/api/bank-accounts",
  CHAT_BADGE_READ_PATH,
]);
