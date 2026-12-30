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
 * not return the connection. Transactions are taken one at a time (a second
 * waits for the first to end), so two transactions of the same request never
 * interleave their savepoints. A lease that opened none holds nobody up: a guard
 * may keep one for a whole request, as it does on the pool.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { PoolClient, QueryConfig } from "pg";
import { isUnlock, withTransactionLocks } from "./pinnedLocks";

interface PinnedScope {
  client: PoolClient;
  /** Serializes transactions: the tail of the queue of their holders. */
  queue: Promise<void>;
  next: number;
  /** The caller takes no new work: what the request starts now uses the pool like any other. */
  ended: boolean;
  /** Everything started in the scope is finished, or given up: the connection is no longer its own. */
  closed: boolean;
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
/** A transaction that waits for one which itself waits for it would never end. */
const NESTED_TRANSACTION = "PINNED_TRANSACTION_WAITED_TOO_LONG";
const LONGEST_WAIT_MS = 20_000;
/** A statement that arrives once the connection may already serve somebody else. */
const SCOPE_CLOSED = "PINNED_SCOPE_CLOSED";
const STILL_BUSY = "PINNED_SCOPE_STILL_BUSY";
const LONGEST_SETTLE_MS = 10_000;
const storage = new AsyncLocalStorage<PinnedScope>();

/** Waits for the transactions and statements the scope already has; false when they take too long. */
async function settle(scope: PinnedScope): Promise<boolean> {
  const finish = async () => {
    let last: unknown;
    while (last !== scope.queue) {
      last = scope.queue;
      await scope.queue;
      await scope.statements?.tail;
    }
    return true;
  };
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), LONGEST_SETTLE_MS);
  });
  try {
    return await Promise.race([finish(), late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A scope the caller ends itself, for work that answers long after it was
 * started. A route may write a history line after its answer; `end` waits for
 * it, so the caller commits it with the rest and nothing reaches the connection
 * once it serves another request. False: something never finished.
 */
export function createPinnedDbScope(client: PoolClient, { isolateFailures = false }: PinnedScopeOptions = {}) {
  const scope: PinnedScope = {
    client,
    queue: Promise.resolve(),
    next: 0,
    ended: false,
    closed: false,
    statements: isolateFailures ? { tail: Promise.resolve() } : null,
  };
  return {
    run: <T>(work: () => Promise<T>): Promise<T> => storage.run(scope, work),
    end: async (): Promise<boolean> => {
      scope.ended = true;
      const settled = scope.closed || (await settle(scope));
      scope.closed = true;
      return settled;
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
  let result: T;
  try {
    result = await scope.run(work);
  } catch (error) {
    await scope.end();
    throw error;
  }
  if (!(await scope.end())) throw new Error(STILL_BUSY);
  return result;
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
function runStatement(scope: PinnedScope, given: unknown[], alone: boolean): unknown {
  // A guard's unlock after the end: its lock ended with the transaction.
  if (scope.closed) return isUnlock(given) ? Promise.resolve({ rows: [] }) : Promise.reject(new Error(SCOPE_CLOSED));
  const args = withTransactionLocks(given);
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

/** Waits until no other lease has a transaction open; the answer gives the turn back. */
async function takeTurn(scope: PinnedScope): Promise<() => void> {
  let giveBack!: () => void;
  const turn = new Promise<void>((resolve) => (giveBack = resolve));
  const ready = scope.queue;
  scope.queue = ready.then(() => turn);
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(NESTED_TRANSACTION)), LONGEST_WAIT_MS);
  });
  try {
    await Promise.race([ready, late]);
    return giveBack;
  } catch (error) {
    giveBack();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** The transactions of one lease: BEGIN / COMMIT / ROLLBACK as savepoints of the held one. */
function leaseTransactions(scope: PinnedScope) {
  const inTransaction = (text: string) => runStatement(scope, [text], false) as Promise<unknown>;
  const savepoints: string[] = [];
  let giveBack: (() => void) | null = null;
  const endTurn = () => {
    if (savepoints.length) return;
    giveBack?.();
    giveBack = null;
  };
  return {
    open: () => savepoints.length > 0,
    async begin() {
      giveBack ??= await takeTurn(scope);
      scope.next += 1;
      const name = `pinned_sp_${scope.next}`;
      savepoints.push(name);
      return inTransaction(`SAVEPOINT ${name}`);
    },
    async commit() {
      const name = savepoints.pop();
      try {
        return await inTransaction(name ? `RELEASE SAVEPOINT ${name}` : "SELECT 1");
      } finally {
        endTurn();
      }
    },
    async rollback() {
      const name = savepoints.pop();
      try {
        if (!name) return await inTransaction("SELECT 1");
        await inTransaction(`ROLLBACK TO SAVEPOINT ${name}`);
        return await inTransaction(`RELEASE SAVEPOINT ${name}`);
      } finally {
        endTurn();
      }
    },
    abandon() {
      savepoints.length = 0;
      endTurn();
    },
  };
}

/** A lease on the held connection for `pool.connect()`, or null outside a scope. */
export async function pinnedDbLease(): Promise<PoolClient | null> {
  const scope = currentScope();
  if (!scope) return null;
  const transactions = leaseTransactions(scope);
  const query = (...args: unknown[]) => {
    const text = statementText(args) ?? "";
    if (BEGIN.test(text)) return transactions.begin();
    if (COMMIT.test(text)) return transactions.commit();
    if (ROLLBACK.test(text)) return transactions.rollback();
    return runStatement(scope, args, !transactions.open());
  };
  return new Proxy(scope.client, {
    get(target, property) {
      if (property === "query") return query;
      if (property === "release") return transactions.abandon;
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
