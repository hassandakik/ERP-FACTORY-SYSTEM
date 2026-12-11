/** Full offline mode (Phase E): the shape of an offline factory route entry. */
export type FactoryOfflineMethod = "POST" | "PUT" | "PATCH" | "DELETE";

export interface FactoryOfflineRoute {
  method: FactoryOfflineMethod;
  /** The route as the server declares it, e.g. "/api/factory/pos/sales/:id". */
  path: string;
  /** The slice that took it offline. */
  slice: string;
}

export const route = (slice: string, method: FactoryOfflineMethod, path: string): FactoryOfflineRoute => ({
  slice,
  method,
  path,
});
