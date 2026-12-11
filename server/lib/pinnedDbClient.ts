/**
 * Full offline mode (Phase E): runs a piece of code with every database call
 * it makes through the application pool held on ONE connection, inside a
 * transaction the caller owns.
 *
 * - On a PC, the local server records a factory request this way: the route's
 *   writes and the request's outbox row commit or roll back together.
 * - In the cloud, the replay of that request runs the live route on the sync
 *   receipt's own transaction, so the request applies exactly once.
 *
 * Inside the scope `pool.query` runs on the held connection, and
 * `pool.connect` hands out a lease on it whose BEGIN / COMMIT / ROLLBACK become
 * a SAVEPOINT / RELEASE / ROLLBACK TO of their own, and whose release() does
 * not return the connection. Leases are taken one at a time (a second waits for
 * the first's release), so two transactions of the same request never
 * interleave their savepoints.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { PoolClient, QueryConfig } from "pg";

interface PinnedScope {
  client: PoolClient;
  /** Serializes leases: the tail of the queue of lease holders. */
  queue: Promise<void>;
  next: number;
}

const storage = new AsyncLocalStorage<PinnedScope>();

/** Runs `work` with the pool held on `client` (which must already be inside a transaction). */
export function runWithPinnedDbClient<T>(client: PoolClient, work: () => Promise<T>): Promise<T> {
  return storage.run({ client, queue: Promise.resolve(), next: 0 }, work);
}

/** The held connection of the current scope, or null outside one. */
export function pinnedDbClient(): PoolClient | null {
  return storage.getStore()?.client ?? null;
}

const BEGIN = /^\s*begin\b/i;
const COMMIT = /^\s*(commit|end)\s*;?\s*$/i;
const ROLLBACK = /^\s*rollback\s*;?\s*$/i;

function statementText(args: unknown[]): string | null {
  const first = args[0];
  if (typeof first === "string") return first;
  if (first && typeof first === "object" && typeof (first as QueryConfig).text === "string") {
    return (first as QueryConfig).text;
  }
  return null;
}

/**
 * A lease on the held connection for `pool.connect()`, or null outside a
 * scope. Resolves once every earlier lease of this scope was released.
 */
export async function pinnedDbLease(): Promise<PoolClient | null> {
  const scope = storage.getStore();
  if (!scope) return null;
  let releaseTurn!: () => void;
  const turn = new Promise<void>((resolve) => (releaseTurn = resolve));
  const ready = scope.queue;
  scope.queue = ready.then(() => turn);
  await ready;

  const client = scope.client;
  const savepoints: string[] = [];
  let released = false;
  const query = (...args: unknown[]) => {
    const text = statementText(args);
    if (text !== null && BEGIN.test(text)) {
      scope.next += 1;
      const name = `pinned_sp_${scope.next}`;
      savepoints.push(name);
      return client.query(`SAVEPOINT ${name}`);
    }
    if (text !== null && COMMIT.test(text)) {
      const name = savepoints.pop();
      return name ? client.query(`RELEASE SAVEPOINT ${name}`) : client.query("SELECT 1");
    }
    if (text !== null && ROLLBACK.test(text)) {
      const name = savepoints.pop();
      return name
        ? client.query(`ROLLBACK TO SAVEPOINT ${name}`).then(() => client.query(`RELEASE SAVEPOINT ${name}`))
        : client.query("SELECT 1");
    }
    return (client.query as (...a: unknown[]) => unknown)(...args);
  };
  const lease = new Proxy(client, {
    get(target, property) {
      if (property === "query") return query;
      if (property === "release") {
        return () => {
          if (released) return;
          released = true;
          releaseTurn();
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return lease;
}
