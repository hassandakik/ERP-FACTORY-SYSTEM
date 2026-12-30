/** Full offline mode (Phase E): the shape of an offline route entry. */
export type FactoryOfflineMethod = "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * How a route works on a PC, when not simply "save here, replay in the cloud":
 * - "review": it changes many records at once (merges, bulk deletes, year end).
 *   It runs on the PC, and the cloud holds it for an Admin or Developer, then
 *   runs it against the cloud's own current records.
 * - "queued": it needs the internet (WhatsApp). It does not run on the PC; it is
 *   kept and sent by the cloud on the next sync.
 * - "local": it only reads or prepares something (a preview, an export). It runs
 *   on the PC, keeps nothing and sends nothing.
 */
export type OfflineHandling = "review" | "queued" | "local";

export interface FactoryOfflineRoute {
  method: FactoryOfflineMethod;
  /** The route as the server declares it, e.g. "/api/factory/pos/sales/:id". */
  path: string;
  /** The slice that took it offline. */
  slice: string;
  handling?: OfflineHandling;
}

export const route = (
  slice: string,
  method: FactoryOfflineMethod,
  path: string,
  handling?: OfflineHandling
): FactoryOfflineRoute => ({ slice, method, path, ...(handling ? { handling } : {}) });
