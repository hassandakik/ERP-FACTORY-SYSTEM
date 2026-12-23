/**
 * In-memory storage under the real offline modules.
 *
 * jsdom and Node have no IndexedDB, so the app's Dexie singleton (`db` in
 * client/src/lib/db.ts) cannot open there. Instead of replacing whole modules
 * with `vi.mock`, a test calls `installMemoryOfflineDb()`: the named tables of that
 * same `db` object are swapped for Map-backed tables for the duration of the
 * test, and every real module (vault, page snapshots, browser outbox, ...) runs
 * unchanged on top of them.
 *
 * The tables model the IndexedDB behaviour the offline code depends on:
 *   - rows are structured-cloned on the way in and out, as IndexedDB does;
 *   - `add` refuses an existing key (ConstraintError);
 *   - `db.transaction(...)` runs one transaction at a time, in call order, and
 *     an exception inside it rolls back every table, as an aborted IndexedDB
 *     transaction does;
 *   - `where(index).equals(value)` matches a plain or compound (`[a+b]`) index.
 *
 * Only the table methods the offline modules call are provided. Calling another
 * one fails loudly (TypeError), so a code change that needs more of Dexie shows
 * up in the test instead of silently passing.
 *
 * Importing this module registers a file-level `afterEach` that restores the
 * real tables.
 */
import { afterEach } from "vitest";
import { db } from "../../../client/src/lib/db";

type Row = object;
type Predicate<T> = (row: T) => boolean;

export interface MemoryTable<T extends Row> {
  /** The stored rows by primary key. Tests may read or seed it directly. */
  readonly rows: Map<string, T>;
  /** Every bulkPut, in order (cloned rows). */
  readonly bulkPuts: T[][];
  /** When set, the next writes (put/add/bulkPut) throw this error, like a full disk (QuotaExceededError). */
  failWrites: Error | null;
}

export interface MemoryOfflineDb {
  readonly offlineReadSnapshots: MemoryTable<Row & { key: string }>;
  readonly offlineReadGrants: MemoryTable<Row & { key: string }>;
  readonly offlineColdStartTickets: MemoryTable<Row & { key: string }>;
  readonly browserOperations: MemoryTable<Row & { id: string }>;
  readonly browserDeviceKeys: MemoryTable<Row & { id: string }>;
  /** True while a `db.transaction` callback is running. */
  readonly writing: boolean;
}

const restores: Array<() => void> = [];

afterEach(() => {
  for (let restore = restores.pop(); restore; restore = restores.pop()) restore();
});

function replaceProperty(target: object, key: string, value: unknown): void {
  const previous = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, writable: true, enumerable: false, value });
  restores.push(() => {
    if (previous) Object.defineProperty(target, key, previous);
    else Reflect.deleteProperty(target, key);
  });
}

function indexMatcher<T extends Row>(index: string, value: unknown): Predicate<T> {
  const fields = index.startsWith("[") && index.endsWith("]") ? index.slice(1, -1).split("+") : [index];
  const values: unknown[] = fields.length > 1 && Array.isArray(value) ? value : [value];
  return (row) => fields.every((field, position) => Reflect.get(row, field) === values[position]);
}

function memoryTable<T extends Row>(keyOf: (row: T) => string) {
  const state: MemoryTable<T> = { rows: new Map(), bulkPuts: [], failWrites: null };
  const write = (row: T) => {
    if (state.failWrites) throw state.failWrites;
    state.rows.set(keyOf(row), structuredClone(row));
  };
  const collection = (predicate: Predicate<T>) => ({
    filter: (next: Predicate<T>) => collection((row) => predicate(row) && next(row)),
    toArray: async () => [...state.rows.values()].filter(predicate).map((row) => structuredClone(row)),
    count: async () => [...state.rows.values()].filter(predicate).length,
    delete: async () => {
      let removed = 0;
      for (const [key, row] of [...state.rows]) {
        if (!predicate(row)) continue;
        state.rows.delete(key);
        removed++;
      }
      return removed;
    },
  });
  const table = {
    get: async (key: string) => structuredClone(state.rows.get(key)),
    put: async (row: T) => {
      write(row);
      return keyOf(row);
    },
    add: async (row: T) => {
      if (state.rows.has(keyOf(row)))
        throw new DOMException("Key already exists in the object store.", "ConstraintError");
      write(row);
      return keyOf(row);
    },
    bulkPut: async (rows: T[]) => {
      if (state.failWrites) throw state.failWrites;
      state.bulkPuts.push(rows.map((row) => structuredClone(row)));
      for (const row of rows) write(row);
    },
    bulkDelete: async (keys: string[]) => {
      for (const key of keys) state.rows.delete(key);
    },
    delete: async (key: string) => {
      state.rows.delete(key);
    },
    where: (index: string) => ({ equals: (value: unknown) => collection(indexMatcher<T>(index, value)) }),
    filter: (predicate: Predicate<T>) => collection(predicate),
    orderBy: (index: string) => {
      const ordered = (direction: 1 | -1) => ({
        reverse: () => ordered(direction === 1 ? -1 : 1),
        toArray: async () =>
          [...state.rows.values()]
            .sort((a, b) => direction * (Number(Reflect.get(a, index)) - Number(Reflect.get(b, index))))
            .map((row) => structuredClone(row)),
      });
      return ordered(1);
    },
    toArray: async () => [...state.rows.values()].map((row) => structuredClone(row)),
  };
  /** Copy the rows now; the returned function puts that copy back. */
  const snapshot = () => {
    const copy = new Map(state.rows);
    return () => {
      state.rows.clear();
      for (const [key, row] of copy) state.rows.set(key, row);
    };
  };
  return { state, table, snapshot };
}

/** Swap the offline tables of the real `db` for in-memory ones until the test ends. */
export function installMemoryOfflineDb(): MemoryOfflineDb {
  const tables = {
    offlineReadSnapshots: memoryTable<Row & { key: string }>((row) => row.key),
    offlineReadGrants: memoryTable<Row & { key: string }>((row) => row.key),
    offlineColdStartTickets: memoryTable<Row & { key: string }>((row) => row.key),
    browserOperations: memoryTable<Row & { id: string }>((row) => row.id),
    browserDeviceKeys: memoryTable<Row & { id: string }>((row) => row.id),
  };
  for (const [name, { table }] of Object.entries(tables)) replaceProperty(db, name, table);

  let tail: Promise<unknown> = Promise.resolve();
  let writing = false;
  replaceProperty(db, "transaction", (...args: unknown[]) => {
    const scope = args.at(-1);
    if (typeof scope !== "function") throw new TypeError("db.transaction needs a scope callback");
    const run = tail.then(async () => {
      const rollback = Object.values(tables).map(({ snapshot }) => snapshot());
      writing = true;
      try {
        return await scope();
      } catch (error) {
        for (const restore of rollback) restore();
        throw error;
      } finally {
        writing = false;
      }
    });
    tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  });

  return {
    offlineReadSnapshots: tables.offlineReadSnapshots.state,
    offlineReadGrants: tables.offlineReadGrants.state,
    offlineColdStartTickets: tables.offlineColdStartTickets.state,
    browserOperations: tables.browserOperations.state,
    browserDeviceKeys: tables.browserDeviceKeys.state,
    get writing() {
      return writing;
    },
  };
}
