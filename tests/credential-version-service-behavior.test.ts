import { describe, expect, it, vi } from "vitest";
import type { DatabaseOrTransaction, DatabasePool, DbTransaction } from "../server/db";
import type { CredentialVersionSession } from "../server/services/security/credentialVersionService";

interface SelectBuilder {
  from: () => SelectBuilder;
  where: () => SelectBuilder;
  limit: () => Promise<unknown[]>;
}
/** The database members the credential service calls; each test supplies mocks for the ones it reaches. */
interface DbDouble {
  select?(fields?: unknown): unknown;
  insert?(table: unknown): unknown;
  execute?(query: unknown): unknown;
  transaction?(callback: (tx: DbTransaction) => Promise<number>): unknown;
}
/** The pool member the session revocation calls. */
interface PoolDouble {
  query?(text: string, values?: unknown[]): unknown;
}
interface InsertBuilder {
  values: () => InsertBuilder;
  onConflictDoNothing: () => InsertBuilder;
  onConflictDoUpdate: () => InsertBuilder;
  returning: () => Promise<unknown[]>;
}

const harness = vi.hoisted(() => ({
  credentialVersions: {
    userId: "credential.userId",
    credentialVersion: "credential.credentialVersion",
  },
}));

vi.mock("@shared/schema", () => ({
  userCredentialVersions: harness.credentialVersions,
}));
vi.mock("drizzle-orm", () => ({
  eq: (column: unknown, value: unknown) => ({ type: "eq", column, value }),
  sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({
    strings: [...strings],
    values,
  }),
}));

import {
  bumpCredentialVersion,
  hydrateActiveCredentialVersion,
  loadCredentialVersion,
  revokeUserCompanySessions,
  revokeUserSessions,
  rotateCredentialsAndRevokeSessions,
} from "../server/services/security/credentialVersionService";

function selectBuilder(rows: unknown[]) {
  const builder: SelectBuilder = {
    from: vi.fn(() => builder),
    where: vi.fn(() => builder),
    limit: vi.fn(async () => rows),
  };
  return builder;
}

function insertBuilder(rows: unknown[]) {
  const builder: InsertBuilder = {
    values: vi.fn(() => builder),
    onConflictDoNothing: vi.fn(() => builder),
    onConflictDoUpdate: vi.fn(() => builder),
    returning: vi.fn(async () => rows),
  };
  return builder;
}

describe("credential version service behavior", () => {
  it("loads an existing version and hydrates session state", async () => {
    const dbDouble: DbDouble = {
      execute: vi.fn(async () => undefined),
      select: vi.fn(() => selectBuilder([{ credentialVersion: 4 }])),
    };
    const db = dbDouble as DatabaseOrTransaction;

    await expect(loadCredentialVersion(db, "u1")).resolves.toBe(4);

    const session: CredentialVersionSession = { userId: "u1" };
    await expect(
      hydrateActiveCredentialVersion(db, session, {
        now: 1000,
        refreshMs: 60_000,
      })
    ).resolves.toBe(4);
    expect(session).toMatchObject({
      activeCredentialVersion: 4,
      credentialVersion: 4,
      credentialVersionCheckedAt: 1000,
    });
  });

  it("uses a fresh cached active version without hitting the database", async () => {
    const select = vi.fn();
    const dbDouble: DbDouble = { select };
    const db = dbDouble as DatabaseOrTransaction;
    const session: CredentialVersionSession = {
      userId: "u2",
      credentialVersion: 7,
      activeCredentialVersion: 7,
      credentialVersionCheckedAt: 1000,
    };

    await expect(
      hydrateActiveCredentialVersion(db, session, {
        now: 1500,
        refreshMs: 1000,
      })
    ).resolves.toBe(7);
    expect(select).not.toHaveBeenCalled();
  });

  it("returns zero for sessions without a user id", async () => {
    const emptyDb: DbDouble = {};
    await expect(hydrateActiveCredentialVersion(emptyDb as DatabaseOrTransaction, {}, { now: 1 })).resolves.toBe(0);
  });

  it("creates a missing credential version row and defaults safely when insert returns nothing", async () => {
    const create = insertBuilder([{ credentialVersion: 0 }]);
    const dbDouble: DbDouble = {
      execute: vi.fn(async () => undefined),
      select: vi.fn(() => selectBuilder([])),
      insert: vi.fn(() => create),
    };
    const db = dbDouble as DatabaseOrTransaction;
    await expect(loadCredentialVersion(db, "new-user")).resolves.toBe(0);
    expect(create.onConflictDoNothing).toHaveBeenCalled();

    const emptyCreate = insertBuilder([]);
    const db2Double: DbDouble = {
      execute: vi.fn(),
      select: vi.fn(() => selectBuilder([])),
      insert: vi.fn(() => emptyCreate),
    };
    const db2 = db2Double as DatabaseOrTransaction;
    await expect(loadCredentialVersion(db2, "new-user-2")).resolves.toBe(0);
  });

  it("bumps credential versions through upsert semantics", async () => {
    const upsert = insertBuilder([{ credentialVersion: 9 }]);
    const txDouble: DbDouble = { execute: vi.fn(), insert: vi.fn(() => upsert) };
    const tx = txDouble as DbTransaction;
    await expect(bumpCredentialVersion(tx, "u3")).resolves.toBe(9);
    expect(upsert.onConflictDoUpdate).toHaveBeenCalled();
  });

  it("revokes all sessions or preserves one explicitly exempt sid", async () => {
    const query = vi.fn(async () => undefined);
    const poolDouble: PoolDouble = { query };
    const pool = poolDouble as DatabasePool;
    await revokeUserSessions(pool, "u4");
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining("sess->>'userId' = $1"), ["u4"]);

    await revokeUserSessions(pool, "u4", "sid-keep");
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining("sid <> $2"), ["u4", "sid-keep"]);
  });

  it("revokes only sessions in the affected company and can preserve one sid", async () => {
    const query = vi.fn(async () => undefined);
    const poolDouble: PoolDouble = { query };
    const pool = poolDouble as DatabasePool;

    await revokeUserCompanySessions(pool, "u-company", 42);
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining("sess->>'currentCompanyId' = $2"), [
      "u-company",
      "42",
    ]);

    await revokeUserCompanySessions(pool, "u-company", 42, "sid-keep");
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining("sid <> $3"), ["u-company", "42", "sid-keep"]);
  });

  it("rotates credentials transactionally and then revokes prior sessions", async () => {
    const upsert = insertBuilder([{ credentialVersion: 3 }]);
    const txDouble: DbDouble = { execute: vi.fn(), insert: vi.fn(() => upsert) };
    const tx = txDouble as DbTransaction;
    const transaction = vi.fn(async (callback: (inner: DbTransaction) => Promise<number>) => callback(tx));
    const dbDouble: DbDouble = { transaction };
    const db = dbDouble as DatabaseOrTransaction;
    const query = vi.fn(async () => undefined);
    const poolDouble: PoolDouble = { query };
    const pool = poolDouble as DatabasePool;

    await expect(
      rotateCredentialsAndRevokeSessions(db, pool, "u5", {
        exceptSid: "current",
      })
    ).resolves.toBe(3);
    expect(transaction).toHaveBeenCalledOnce();
    expect(query).toHaveBeenCalledWith(expect.stringContaining("sid <> $2"), ["u5", "current"]);
  });
});
