import { describe, expect, it, vi } from "vitest";
import type { DbTransaction } from "../server/db";
import { transactionOver } from "./helpers/fakeClientTransaction";
import {
  assertTestCutoverDatabase,
  cutoverWriterIsRehearsal,
  testCutoverTarget,
  TEST_CUTOVER_ENABLE,
  withAuthorizedTestCutoverWriter,
} from "../server/services/intercompany/propertiesTestCutoverAuthority";

const config = {
  PROPERTIES_TEST_CUTOVER_ENABLE: TEST_CUTOVER_ENABLE,
  PROPERTIES_TEST_CUTOVER_DATABASE: "erp_test_copy",
  PROPERTIES_TEST_CUTOVER_SOURCE_DATABASE: "erp_live",
  DATABASE_URL: "postgresql://user:password@localhost/erp_test_copy",
};
const actor = { userId: "reviewer", username: "reviewer", role: "Developer" };
/** A real transaction whose statements answer with `answers`, in order; one statement more fails. */
const answering = (...answers: unknown[][]) =>
  transactionOver(() => {
    const rows = answers.shift();
    if (!rows) throw new Error("no further statement expected");
    return { rows };
  });

describe("Permanent Properties transfer test-only authority", () => {
  it("is disabled by default and requires an explicitly different database", () => {
    expect(testCutoverTarget({})).toBeNull();
    expect(testCutoverTarget({ ...config, PROPERTIES_TEST_CUTOVER_ENABLE: "true" })).toBeNull();
    expect(testCutoverTarget({ ...config, PROPERTIES_TEST_CUTOVER_SOURCE_DATABASE: "erp_test_copy" })).toBeNull();
    expect(testCutoverTarget({ ...config, DATABASE_URL: "postgresql://user:password@localhost/erp_live" })).toBeNull();
    expect(testCutoverTarget({ ...config, DATABASE_URL: "https://localhost/erp_test_copy" })).toBeNull();
    expect(testCutoverTarget(config)).toBe("erp_test_copy");
    expect(() => assertTestCutoverDatabase("erp_live", config)).toThrow(/disabled/);
    expect(assertTestCutoverDatabase("erp_test_copy", config)).toBe("erp_test_copy");
  });
  it("cannot reuse a test-write capability on another transaction or after completion", async () => {
    vi.stubEnv("NODE_ENV", "production");
    for (const [key, value] of Object.entries(config)) vi.stubEnv(key, value);
    const tx = await answering(
      [{ db: "erp_test_copy" }],
      [{ username: "reviewer", active: true, role: null }],
      [{ role: "Developer" }]
    );
    const other = {} as DbTransaction;
    try {
      expect(() => cutoverWriterIsRehearsal(tx, actor)).toThrow(/disabled/);
      const result = await withAuthorizedTestCutoverWriter(tx, actor, async (username, database) => {
        expect(username).toBe("reviewer");
        expect(database).toBe("erp_test_copy");
        expect(cutoverWriterIsRehearsal(tx, actor)).toBe(false);
        expect(() => cutoverWriterIsRehearsal(other, actor)).toThrow(/disabled/);
        expect(() => cutoverWriterIsRehearsal(tx, { ...actor, role: "Owner" })).toThrow(/Developer/);
        return "checked";
      });
      expect(result).toBe("checked");
      expect(() => cutoverWriterIsRehearsal(tx, actor)).toThrow(/disabled/);
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("rejects a mismatched actual database and revoked or inactive accounts before granting writes", async () => {
    for (const [key, value] of Object.entries(config)) vi.stubEnv(key, value);
    const work = vi.fn(async () => true);
    try {
      for (const [db, active, role] of [
        ["erp_live", true, "Developer"],
        ["erp_test_copy", false, "Developer"],
        ["erp_test_copy", true, "Owner"],
      ] as const) {
        const tx = await answering([{ db }], [{ username: "reviewer", active, role: null }], [{ role }]);
        await expect(withAuthorizedTestCutoverWriter(tx, actor, work)).rejects.toThrow();
      }
      expect(work).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

import {
  withCommittedHistoricalLifecycleTx,
  hasCommittedHistoricalLifecycleAuthority,
} from "../server/services/intercompany/historical-receipt/committedHistoricalLifecycleAuthority";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";
import type { Trade } from "../server/services/intercompany/tradeSyncLoadTradeTx";

describe("Committed demo linked lifecycle authority", () => {
  const trade = { id: 11, sourceCompanyId: 13, destinationCompanyId: 1, physicalContainerId: 687 } as Trade;
  const identity = { initiatingCompanyId: 1, actorUserId: "reviewer", actorRole: "Admin" };
  const scope = createTenantDatabaseScope(1, [13], "authorized-companies");
  const transaction = (database: string, member: boolean, committed: boolean) =>
    answering([{ db: database }], [], [], [{ ok: member }], [{ ok: committed }]);
  it("allows only the exact operation and trade on the verified committed demo transaction", async () => {
    for (const [key, value] of Object.entries(config)) vi.stubEnv(key, value);
    const tx = await transaction("erp_test_copy", true, true),
      other = {} as DbTransaction;
    try {
      await runWithDatabaseScopeRuntimeContext(scope, () =>
        withCommittedHistoricalLifecycleTx(tx, trade, identity, "receipt", async () => {
          expect(hasCommittedHistoricalLifecycleAuthority(tx, 11, "receipt")).toBe(true);
          expect(hasCommittedHistoricalLifecycleAuthority(tx, 11, "goods-adjustment")).toBe(false);
          expect(hasCommittedHistoricalLifecycleAuthority(tx, 12)).toBe(false);
          expect(hasCommittedHistoricalLifecycleAuthority(other, 11)).toBe(false);
        })
      );
      expect(hasCommittedHistoricalLifecycleAuthority(tx, 11)).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("fails closed for mismatched database, revoked membership, missing committed evidence and unauthorized scope", async () => {
    for (const [key, value] of Object.entries(config)) vi.stubEnv(key, value);
    const work = vi.fn(async () => true);
    try {
      for (const tx of await Promise.all([
        transaction("erp_live", true, true),
        transaction("erp_test_copy", false, true),
        transaction("erp_test_copy", true, false),
      ])) {
        await expect(
          runWithDatabaseScopeRuntimeContext(scope, () =>
            withCommittedHistoricalLifecycleTx(tx, trade, identity, "goods-adjustment", work)
          )
        ).rejects.toThrow();
        expect(hasCommittedHistoricalLifecycleAuthority(tx, 11)).toBe(false);
      }
      const unscoped = await transaction("erp_test_copy", true, true);
      await expect(
        runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(1, [], "authorized-companies"), () =>
          withCommittedHistoricalLifecycleTx(unscoped, trade, identity, "receipt", work)
        )
      ).rejects.toThrow();
      expect(work).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("Committed production historical receipt authority", () => {
  const trade = { id: 223, sourceCompanyId: 13, destinationCompanyId: 9, physicalContainerId: 723 } as Trade;
  const identity = { initiatingCompanyId: 9, actorUserId: "receiver", actorRole: "Admin" };
  const scope = createTenantDatabaseScope(9, [13], "authorized-companies");
  const productionIdentity = { db: "erp_live", cluster: "1234567890123456789", primary: true, rlsRole: true };
  function configure() {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATABASE_URL", "postgresql://user:password@db.example.com/erp_live");
    vi.stubEnv("PROPERTIES_TEST_CUTOVER_ENABLE", "");
  }
  const transaction = (database: typeof productionIdentity, member = true, committed = true) =>
    answering([database], [], [], [{ ok: member }], [{ ok: committed }]);
  it("limits locked freight to verified unreceived Lubumbashi trades and never grants goods editing", async () => {
    configure();
    const linked = { ...trade, destinationCompanyId: 1 };
    const admin = { ...identity, initiatingCompanyId: 1 };
    const run = (tx: DbTransaction, work: () => Promise<void>) =>
      runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(1, [13], "authorized-companies"), () =>
        withCommittedHistoricalLifecycleTx(tx, linked, admin, "locked-freight", work)
      );
    try {
      const tx = await answering([productionIdentity], [], [], [{ ok: true }], [{ ok: true }], [{ ok: true }]);
      await run(tx, async () => {
        expect(hasCommittedHistoricalLifecycleAuthority(tx, 223, "locked-freight")).toBe(true);
        expect(hasCommittedHistoricalLifecycleAuthority(tx, 223, "goods-adjustment")).toBe(false);
        expect(hasCommittedHistoricalLifecycleAuthority(tx, 223, "receipt")).toBe(false);
        expect(hasCommittedHistoricalLifecycleAuthority(tx, 224, "locked-freight")).toBe(false);
      });
      expect(hasCommittedHistoricalLifecycleAuthority(tx, 223)).toBe(false);
      const work = vi.fn(async () => undefined);
      const unlocked = await answering([productionIdentity], [], [], [{ ok: true }], [{ ok: true }], [{ ok: false }]);
      await expect(run(unlocked, work)).rejects.toThrow(/locked original/);
      await expect(run(await transaction({ ...productionIdentity, primary: false }), work)).rejects.toThrow();
      await expect(run(await transaction(productionIdentity, false), work)).rejects.toThrow();
      await expect(run(await transaction(productionIdentity, true, false), work)).rejects.toThrow();
      await expect(
        runWithDatabaseScopeRuntimeContext(scope, () =>
          withCommittedHistoricalLifecycleTx(tx, trade, identity, "locked-freight", work)
        )
      ).rejects.toThrow(/Lubumbashi/);
      expect(work).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("grants initial freight on the verified Properties to Lubumbashi pair only to a source Owner or Developer", async () => {
    configure();
    const linked = { ...trade, destinationCompanyId: 1 };
    const owner = { ...identity, initiatingCompanyId: 13, actorRole: "Owner" };
    const sourceScope = createTenantDatabaseScope(13, [1], "authorized-companies");
    const work = vi.fn(async () => undefined);
    const run = (tx: DbTransaction, actor = owner, candidate = linked, callback = work) =>
      runWithDatabaseScopeRuntimeContext(sourceScope, () =>
        withCommittedHistoricalLifecycleTx(tx, candidate, actor, "initial-freight", callback)
      );
    try {
      const tx = await transaction(productionIdentity);
      await run(
        tx,
        owner,
        linked,
        vi.fn(async () => {
          expect(hasCommittedHistoricalLifecycleAuthority(tx, linked.id, "initial-freight")).toBe(true);
          expect(hasCommittedHistoricalLifecycleAuthority(tx, linked.id, "goods-adjustment")).toBe(false);
          expect(hasCommittedHistoricalLifecycleAuthority(tx, linked.id, "locked-freight")).toBe(false);
        })
      );
      expect(hasCommittedHistoricalLifecycleAuthority(tx, linked.id)).toBe(false);
      await expect(run(await transaction(productionIdentity), { ...owner, actorRole: "Admin" })).rejects.toThrow();
      await expect(run(await transaction(productionIdentity), { ...owner, initiatingCompanyId: 1 })).rejects.toThrow();
      const otherPair = await transaction(productionIdentity);
      await expect(
        runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(13, [9], "authorized-companies"), () =>
          withCommittedHistoricalLifecycleTx(otherPair, trade, owner, "initial-freight", work)
        )
      ).rejects.toThrow(/Lubumbashi/);
      await expect(run(await transaction(productionIdentity, false))).rejects.toThrow();
      await expect(run(await transaction(productionIdentity, true, false))).rejects.toThrow();
      await expect(run(await transaction({ ...productionIdentity, rlsRole: false }))).rejects.toThrow();
      expect(work).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("grants only the source Owner/Developer an additional carrier freight operation on another committed ERP destination", async () => {
    configure();
    const owner = { ...identity, initiatingCompanyId: 13, actorRole: "Owner" };
    const scoped = createTenantDatabaseScope(13, [9], "authorized-companies");
    const work = vi.fn(async () => undefined);
    const eligible = () => answering([productionIdentity], [], [], [{ ok: true }], [{ ok: true }], [{ ok: true }]);
    const run = (tx: DbTransaction, actor = owner) =>
      runWithDatabaseScopeRuntimeContext(scoped, () =>
        withCommittedHistoricalLifecycleTx(tx, trade, actor, "additional-carrier-freight", async () => {
          expect(hasCommittedHistoricalLifecycleAuthority(tx, trade.id, "additional-carrier-freight")).toBe(true);
          expect(hasCommittedHistoricalLifecycleAuthority(tx, trade.id, "goods-adjustment")).toBe(false);
          await work();
        })
      );
    try {
      const tx = await eligible();
      await run(tx);
      expect(work).toHaveBeenCalledTimes(1);
      expect(hasCommittedHistoricalLifecycleAuthority(tx, trade.id)).toBe(false);
      await expect(run(await eligible(), { ...owner, actorRole: "Admin" })).rejects.toThrow();
      await expect(run(await eligible(), { ...owner, initiatingCompanyId: 9 })).rejects.toThrow();
      await expect(run(await transaction(productionIdentity, false))).rejects.toThrow();
      await expect(run(await transaction(productionIdentity, true, false))).rejects.toThrow();
      await expect(
        run(await answering([productionIdentity], [], [], [{ ok: true }], [{ ok: true }], [{ ok: false }]))
      ).rejects.toThrow();
      expect(work).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("allows a receipt on the verified original production database only while its transaction is active", async () => {
    configure();
    const tx = await transaction(productionIdentity);
    try {
      await runWithDatabaseScopeRuntimeContext(scope, () =>
        withCommittedHistoricalLifecycleTx(tx, trade, identity, "receipt", async () => {
          expect(hasCommittedHistoricalLifecycleAuthority(tx, 223, "receipt")).toBe(true);
          expect(hasCommittedHistoricalLifecycleAuthority(tx, 223, "goods-adjustment")).toBe(false);
          expect(hasCommittedHistoricalLifecycleAuthority(tx, 224)).toBe(false);
          expect(hasCommittedHistoricalLifecycleAuthority({} as DbTransaction, 223)).toBe(false);
        })
      );
      expect(hasCommittedHistoricalLifecycleAuthority(tx, 223)).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("rejects copied databases, replicas, RLS bypass, revoked membership and absent matching production evidence", async () => {
    configure();
    const work = vi.fn(async () => true);
    try {
      for (const tx of await Promise.all([
        transaction({ ...productionIdentity, db: "erp_copy" }),
        transaction({ ...productionIdentity, primary: false }),
        transaction({ ...productionIdentity, rlsRole: false }),
        transaction(productionIdentity, false, true),
        transaction(productionIdentity, true, false),
      ])) {
        await expect(
          runWithDatabaseScopeRuntimeContext(scope, () =>
            withCommittedHistoricalLifecycleTx(tx, trade, identity, "receipt", work)
          )
        ).rejects.toThrow();
        expect(hasCommittedHistoricalLifecycleAuthority(tx, 223)).toBe(false);
      }
      const adjustment = await transaction(productionIdentity);
      await expect(
        runWithDatabaseScopeRuntimeContext(scope, () =>
          withCommittedHistoricalLifecycleTx(adjustment, trade, identity, "goods-adjustment", work)
        )
      ).rejects.toThrow();
      const unscoped = await transaction(productionIdentity);
      await expect(
        runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(9, [], "authorized-companies"), () =>
          withCommittedHistoricalLifecycleTx(unscoped, trade, identity, "receipt", work)
        )
      ).rejects.toThrow();
      expect(work).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
