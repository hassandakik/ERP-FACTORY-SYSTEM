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
  /** The caller's transaction is over: work the request left running uses the pool like any other. */
  ended: boolean;
  /** Serializes statements where each undoes itself on failure; null: statements run as they come. */
  statements: { tail: Promise<unknown> } | null;
}

/**
 * Outside a transaction of its own, a route's failed statement normally leaves
 * the others alone; on the caller's one transaction it would spoil everything
 * after it. `isolateFailures` gives each such statement a savepoint, so a route
 * that carries on after a failure behaves as it does on the pool.
 */
export interface PinnedScopeOptions {
  isolateFailures?: boolean;
}

const OUTSIDE_SCOPE = "PINNED_QUERY_OUTSIDE_SCOPE";
const storage = new AsyncLocalStorage<PinnedScope>();

/** A scope the caller ends itself, for work that answers long after it was started. */
export function createPinnedDbScope(client: PoolClient, { isolateFailures = false }: PinnedScopeOptions = {}) {
  const scope: PinnedScope = {
    client,
    queue: Promise.resolve(),
    next: 0,
    ended: false,
    statements: isolateFailures ? { tail: Promise.resolve() } : null,
  };
  return {
    run: <T>(work: () => Promise<T>): Promise<T> => storage.run(scope, work),
    end: () => {
      scope.ended = true;
    },
  };
}

/** Runs `work` with the pool held on `client` (which must already be inside a transaction). */
export async function runWithPinnedDbClient<T>(
  client: PoolClient,
  work: () => Promise<T>,
  options: PinnedScopeOptions = {}
): Promise<T> {
  const scope = createPinnedDbScope(client, options);
  try {
    return await scope.run(work);
  } finally {
    scope.end();
  }
}

function currentScope(): PinnedScope | null {
  const scope = storage.getStore();
  return scope && !scope.ended ? scope : null;
}

/** The held connection of the current scope, or null outside one. */
export function pinnedDbClient(): PoolClient | null {
  return currentScope()?.client ?? null;
}

type AnyQuery = (...args: unknown[]) => unknown;

/** A plain statement answered by a promise (not a cursor, a stream or a callback). */
function isPlainStatement(args: unknown[]) {
  const first = args[0] as { submit?: unknown } | string | undefined;
  const cursor = typeof first === "object" && typeof first?.submit === "function";
  return !cursor && typeof args.at(-1) !== "function";
}

/** Runs one statement in the scope; `alone`: it belongs to no transaction of the route's own. */
function runStatement(scope: PinnedScope, args: unknown[], alone: boolean): unknown {
  const query = scope.client.query.bind(scope.client) as AnyQuery;
  const { statements } = scope;
  if (!statements || !isPlainStatement(args)) return query(...args);
  const run = async () => {
    if (!alone) return query(...args);
    scope.next += 1;
    const name = `pinned_st_${scope.next}`;
    await query(`SAVEPOINT ${name}`);
    try {
      const result = await query(...args);
      await query(`RELEASE SAVEPOINT ${name}`);
      return result;
    } catch (error) {
      await query(`ROLLBACK TO SAVEPOINT ${name}`);
      await query(`RELEASE SAVEPOINT ${name}`);
      throw error;
    }
  };
  const answer = statements.tail.then(run, run);
  statements.tail = answer.catch(() => undefined);
  return answer;
}

/** `pool.query` inside a scope: a statement of its own on the held connection. */
export function pinnedPoolQuery(args: unknown[]): unknown {
  const scope = currentScope();
  if (!scope) throw new Error(OUTSIDE_SCOPE);
  return runStatement(scope, args, true);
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
  const scope = currentScope();
  if (!scope) return null;
  let releaseTurn!: () => void;
  const turn = new Promise<void>((resolve) => (releaseTurn = resolve));
  const ready = scope.queue;
  scope.queue = ready.then(() => turn);
  await ready;

  const client = scope.client;
  const inTransaction = (text: string) => runStatement(scope, [text], false) as Promise<unknown>;
  const savepoints: string[] = [];
  let released = false;
  const query = (...args: unknown[]) => {
    const text = statementText(args);
    if (text !== null && BEGIN.test(text)) {
      scope.next += 1;
      const name = `pinned_sp_${scope.next}`;
      savepoints.push(name);
      return inTransaction(`SAVEPOINT ${name}`);
    }
    if (text !== null && COMMIT.test(text)) {
      const name = savepoints.pop();
      return inTransaction(name ? `RELEASE SAVEPOINT ${name}` : "SELECT 1");
    }
    if (text !== null && ROLLBACK.test(text)) {
      const name = savepoints.pop();
      return name
        ? inTransaction(`ROLLBACK TO SAVEPOINT ${name}`).then(() => inTransaction(`RELEASE SAVEPOINT ${name}`))
        : inTransaction("SELECT 1");
    }
    return runStatement(scope, args, savepoints.length === 0);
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
