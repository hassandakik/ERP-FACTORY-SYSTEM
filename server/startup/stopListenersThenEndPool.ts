/**
 * Shutdown order for the database pool.
 *
 * The LISTEN relays (company FX rate cache invalidation and the WebSocket
 * realtime relay) each hold a dedicated pool client for as long as they
 * listen. pg's Pool.end() waits for every checked-out client, so ending the
 * pool before they stop never resolves and the process never exits. Each
 * listener is stopped first; one that fails to stop is reported and the
 * others still run, so the pool is always ended last.
 */
export interface PoolListener {
  name: string;
  stop: () => Promise<void>;
}

export async function stopListenersThenEndPool(
  listeners: readonly PoolListener[],
  endPool: () => Promise<void>,
  onStopError: (name: string, error: unknown) => void
): Promise<void> {
  for (const listener of listeners) {
    try {
      await listener.stop();
    } catch (error: unknown) {
      onStopError(listener.name, error);
    }
  }
  await endPool();
}
