import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Companies a write request touched besides the acting company.
 *
 * The realtime write signal broadcasts to the company of the session that made
 * the request. An intercompany write also posts or changes the other company's
 * voucher in the same transaction; without this, that company's open screens
 * never hear about it. Posting code records the companies it wrote, and the
 * write signal broadcasts to each of them once the response succeeds.
 *
 * Kept free of other imports so any service can call it.
 */
const storage = new AsyncLocalStorage<Set<number>>();

export function runWithRealtimeWriteScope<T>(companies: Set<number>, callback: () => T): T {
  return storage.run(companies, callback);
}

/** Record that the current request wrote data owned by `companyId`. No-op outside a request. */
export function noteRealtimeCompanyWrite(companyId: unknown): void {
  const companies = storage.getStore();
  if (!companies) return;
  const id = Number(companyId);
  if (Number.isSafeInteger(id) && id > 0) companies.add(id);
}
