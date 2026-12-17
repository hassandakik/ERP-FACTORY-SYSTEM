import type { PoolClient } from "pg";

/**
 * The apply handlers seen without their per-kind event types. Each handler is
 * looked up by the kind of the event it receives, and that event was prepared
 * and validated for exactly that kind, so the kind-erased view is safe.
 */
export interface Phase9KindHandler {
  authorize(client: PoolClient, event: unknown): Promise<unknown>;
  apply(
    client: PoolClient,
    event: unknown,
    context: { readonly overrideConflicts: readonly string[]; siteId: string; pcRecordSite: string; mergeInto?: number }
  ): Promise<unknown>;
  verify(client: PoolClient, event: unknown, result: unknown): Promise<unknown>;
}
