import { API } from "./endpoints";

/** Small lists and counts the server answers at once, so a slow reply means a stalled connection. */
export const QUICK_LOOKUP_PATHS: ReadonlySet<string> = new Set([
  API.ledgerAccounts.list.path,
  API.bankAccounts.list.path,
  "/api/chat/unread-count",
]);
