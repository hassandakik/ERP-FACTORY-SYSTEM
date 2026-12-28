/** The unread chat badge, polled in the background. */
export const CHAT_UNREAD_COUNT_PATH = "/api/chat/unread-count";

/**
 * Small lists that screens wait on, retried quickly when a read stalls (see
 * `lib/readDeadline.ts`). No imports, so Node's own test runner can load it.
 */
export const LOOKUP_READ_PATHS: ReadonlySet<string> = new Set([
  "/api/ledger-accounts",
  "/api/bank-accounts",
  CHAT_UNREAD_COUNT_PATH,
]);
