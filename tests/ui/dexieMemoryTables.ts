import Dexie, { type Collection, type IndexableType, type Table } from "dexie";
import { vi } from "vitest";
import { db } from "@/lib/db";

/**
 * In-memory stand-in for the IndexedDB storage behind the real `db` Dexie
 * instance, which a node test environment cannot open. Every table method the
 * code under test touches is spied on the real table object, and
 * `db.transaction` runs its scope serially (as IndexedDB serializes
 * overlapping read/write transactions) and restores every registered table if
 * the scope throws (as an aborted IndexedDB transaction does).
 *
 * Indexed reads are answered through the real `WhereClause.equals`, so only
 * one table may answer `where(...).equals(...)` reads per installed harness.
 * Restore with `vi.restoreAllMocks()` after each test.
 */

interface RegisteredTable {
  snapshot(): () => void;
}

function hasScope(value: unknown): value is () => unknown {
  return typeof value === "function";
}

export function installMemoryDexie() {
  const tables: RegisteredTable[] = [];
  let tail: Promise<unknown> = Promise.resolve();
  const state = { writing: false };

  /** Backs `table` with `rows`, keyed by `keyOf`. Values are cloned on every read and write. */
  function memoryTable<T, K extends string>(table: Table<T, K>, rows: Map<string, T>, keyOf: (row: T) => K) {
    tables.push({
      snapshot() {
        const before = new Map([...rows].map(([key, row]) => [key, structuredClone(row)]));
        return () => {
          rows.clear();
          before.forEach((row, key) => rows.set(key, row));
        };
      },
    });
    const read = (key: unknown) => {
      const row = typeof key === "string" ? rows.get(key) : undefined;
      return row === undefined ? undefined : structuredClone(row);
    };
    const store = (row: T) => {
      const key = keyOf(row);
      rows.set(key, structuredClone(row));
      return key;
    };
    const spies = {
      get: vi.spyOn(table, "get").mockImplementation((key: unknown) => Dexie.Promise.resolve(read(key))),
      put: vi.spyOn(table, "put").mockImplementation((row: T) => Dexie.Promise.resolve(store(row))),
      add: vi
        .spyOn(table, "add")
        .mockImplementation((row: T) =>
          rows.has(keyOf(row)) ? Dexie.Promise.reject(new Error("ConstraintError")) : Dexie.Promise.resolve(store(row))
        ),
      delete: vi.spyOn(table, "delete").mockImplementation((key: K) => {
        rows.delete(key);
        return Dexie.Promise.resolve();
      }),
      bulkDelete: vi.spyOn(table, "bulkDelete").mockImplementation((keys: K[]) => {
        keys.forEach((key) => rows.delete(key));
        return Dexie.Promise.resolve();
      }),
      bulkPut: vi.spyOn(table, "bulkPut").mockImplementation((items: readonly T[]) => {
        const keys = items.map(store);
        const last = keys.at(-1);
        return last === undefined ? Dexie.Promise.reject(new Error("empty bulkPut")) : Dexie.Promise.resolve(last);
      }),
    };
    return spies;
  }

  /**
   * Answers `table.where(index).equals(value)[.filter(fn)].toArray()` with the
   * rows `select(value)` picks, after the chained filters.
   */
  function memoryIndex<T, K extends string>(table: Table<T, K>, select: (value: IndexableType) => T[]) {
    return vi.spyOn(db.WhereClause.prototype, "equals").mockImplementation((value: IndexableType) => {
      const collection: Collection<T, K> = table.toCollection();
      const filters: ((row: T) => boolean)[] = [];
      vi.spyOn(collection, "filter").mockImplementation((filter: (row: T) => boolean) => {
        filters.push(filter);
        return collection;
      });
      vi.spyOn(collection, "toArray").mockImplementation(() =>
        Dexie.Promise.resolve(structuredClone(select(value).filter((row) => filters.every((filter) => filter(row)))))
      );
      return collection;
    });
  }

  const transaction = vi.spyOn(db, "transaction").mockImplementation((...args: unknown[]) => {
    const scope = args.at(-1);
    if (!hasScope(scope)) return Dexie.Promise.reject(new Error("transaction without a scope"));
    const next = tail.then(async () => {
      const restores = tables.map((table) => table.snapshot());
      state.writing = true;
      try {
        return await scope();
      } catch (error) {
        restores.forEach((restore) => restore());
        throw error;
      } finally {
        state.writing = false;
      }
    });
    tail = next.then(
      () => undefined,
      () => undefined
    );
    return Dexie.Promise.resolve(next);
  });

  return { memoryTable, memoryIndex, transaction, state };
}
