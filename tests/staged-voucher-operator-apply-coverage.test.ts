/**
 * Phase 8 manual operator entrypoint (server/edge/stagedVoucherOperatorApply.ts):
 * every config refusal, the staged-sequence guard, the apply wrapper (scope,
 * client release, posting callback) and the CLI dispatcher (usage, success,
 * refusal). The apply store is stubbed at its module boundary; the CLI runs
 * against a fake pool so it never ends the shared one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  apply: vi.fn(),
  post: vi.fn(async () => ({ voucherId: 77 })),
}));

vi.mock("../server/edge/applyStore.mjs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/edge/applyStore.mjs")>()),
  applyStagedVoucherOnce: (...args: unknown[]) => store.apply(...args),
}));
vi.mock("../server/edge/voucherPosting", () => ({
  postApprovedPhase8Journal: (...args: unknown[]) => store.post(...(args as [])),
}));

import { pool } from "../server/db";
import { printedLines } from "./helpers/printedLines";
import { readPhase8OperatorConfig, runPhase8OperatorApply } from "../server/edge/stagedVoucherOperatorApply";
import { getDatabaseScopeRuntimeContext } from "../server/services/security/databaseScopeRuntimeContext";

const SITE = "11111111-2222-4333-8444-555555555555";
// Mirrors the unexported acknowledgement in server/edge/edgeRuntimePolicy.mjs.
const CLOUD_FENCE_ACK = "CLOUD_WRITES_DISABLED_FOR_FACTORY_HANDOFF";
const ENV_KEYS = [
  "FACTORY_EDGE_MODE",
  "FACTORY_CLOUD_WRITE_MODE",
  "FACTORY_CLOUD_FENCE_ACK",
  "FACTORY_SYNC_RECEIVE_ENABLED",
  "FACTORY_PHASE8_APPLY_ENABLED",
  "FACTORY_PHASE8_APPLY_ACK",
  "FACTORY_SYNC_SITE_ID",
  "FACTORY_PHASE8_BASELINE_SHA256",
  "FACTORY_PHASE8_COMPANY_ID",
  "FACTORY_CLOUD_WRITER_EPOCH",
] as const;
const saved: Record<string, string | undefined> = {};

function validEnv(companyId = 7): Record<string, string> {
  return {
    FACTORY_EDGE_MODE: "cloud",
    FACTORY_CLOUD_WRITE_MODE: "fenced",
    FACTORY_CLOUD_FENCE_ACK: CLOUD_FENCE_ACK,
    FACTORY_SYNC_RECEIVE_ENABLED: "1",
    FACTORY_PHASE8_APPLY_ENABLED: "1",
    FACTORY_PHASE8_APPLY_ACK: "LAN_FROZEN_AND_CLOUD_EPOCH_APPROVED",
    FACTORY_SYNC_SITE_ID: SITE,
    FACTORY_PHASE8_BASELINE_SHA256: "b".repeat(64),
    FACTORY_PHASE8_COMPANY_ID: String(companyId),
    FACTORY_CLOUD_WRITER_EPOCH: "3",
  };
}

beforeEach(() => {
  for (const key of ENV_KEYS) saved[key] = process.env[key];
  store.apply.mockReset();
  store.post.mockClear();
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  vi.restoreAllMocks();
});

describe("readPhase8OperatorConfig", () => {
  it("returns the frozen operator config when every acknowledgement is present", () => {
    const config = readPhase8OperatorConfig(validEnv(42));
    expect(config).toEqual({
      siteId: SITE,
      companyId: 42,
      cloudEpoch: "3",
      baselineSha256: "b".repeat(64),
      operatorAck: "LAN_FROZEN_AND_CLOUD_EPOCH_APPROVED",
    });
    expect(Object.isFrozen(config)).toBe(true);
  });

  it.each([
    ["unfenced cloud", { FACTORY_CLOUD_WRITE_MODE: "primary", FACTORY_CLOUD_FENCE_ACK: "" }],
    ["receive disabled", { FACTORY_SYNC_RECEIVE_ENABLED: "0" }],
    ["apply disabled", { FACTORY_PHASE8_APPLY_ENABLED: "" }],
    ["wrong operator ack", { FACTORY_PHASE8_APPLY_ACK: "yes" }],
    ["missing site", { FACTORY_SYNC_SITE_ID: "" }],
    ["missing baseline", { FACTORY_PHASE8_BASELINE_SHA256: "" }],
    ["malformed baseline", { FACTORY_PHASE8_BASELINE_SHA256: "B".repeat(64) }],
    ["zero company", { FACTORY_PHASE8_COMPANY_ID: "0" }],
    ["missing company", { FACTORY_PHASE8_COMPANY_ID: undefined }],
    ["missing epoch", { FACTORY_CLOUD_WRITER_EPOCH: undefined }],
    ["negative epoch", { FACTORY_CLOUD_WRITER_EPOCH: "-1" }],
    ["unsafe epoch", { FACTORY_CLOUD_WRITER_EPOCH: "9999999999999999" }],
  ])("refuses when %s", (_label, override) => {
    const env: Record<string, string | undefined> = { ...validEnv(), ...override };
    expect(() => readPhase8OperatorConfig(env)).toThrow("PHASE8_OPERATOR_APPLICATION_DISABLED");
  });

  it("refuses a LAN edge even with every phase 8 acknowledgement", () => {
    const env = { ...validEnv(), FACTORY_EDGE_MODE: "lan" };
    expect(() => readPhase8OperatorConfig(env)).toThrow();
  });
});

describe("runPhase8OperatorApply", () => {
  it.each(["0", "-3", "abc", "1.5", "01", "12345678901234567"])(
    "refuses sequence %s before reading config or leasing a client",
    async (sequence) => {
      Object.assign(process.env, validEnv());
      const connect = vi.spyOn(pool, "connect");
      await expect(runPhase8OperatorApply(sequence)).rejects.toThrow("PHASE8_SEQUENCE_INVALID");
      expect(connect).not.toHaveBeenCalled();
      expect(store.apply).not.toHaveBeenCalled();
    }
  );

  it("refuses when operator application is disabled", async () => {
    Object.assign(process.env, validEnv());
    delete process.env.FACTORY_PHASE8_APPLY_ENABLED;
    const connect = vi.spyOn(pool, "connect");
    await expect(runPhase8OperatorApply("5")).rejects.toThrow("PHASE8_OPERATOR_APPLICATION_DISABLED");
    expect(connect).not.toHaveBeenCalled();
    expect(store.apply).not.toHaveBeenCalled();
  });

  it("applies under the tenant scope, posts through the same client and releases it", async () => {
    Object.assign(process.env, validEnv(9));
    const client = { release: vi.fn(), query: vi.fn(async () => ({ rows: [] })) };
    vi.spyOn(pool, "connect").mockImplementation(async () => client);
    let scope: unknown;
    store.apply.mockImplementation(async (queryable, _input, posting) => {
      scope = getDatabaseScopeRuntimeContext();
      const posted = await (posting as (c: unknown, e: unknown) => Promise<unknown>)(queryable, { id: "evt" });
      return { applied: true, posted };
    });

    const receipt = await runPhase8OperatorApply("9999999999999999");

    expect(receipt).toEqual({ applied: true, posted: { voucherId: 77 } });
    const [queryable, input] = store.apply.mock.calls[0];
    expect(queryable).toBe(client);
    expect(input).toMatchObject({ siteId: SITE, companyId: 9, cloudEpoch: "3", sequence: "9999999999999999" });
    expect(store.post).toHaveBeenCalledWith(client, { id: "evt" }, SITE);
    expect(scope).toMatchObject({ companyId: 9 });
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it("releases the client when the store refuses", async () => {
    Object.assign(process.env, validEnv(9));
    const client = { release: vi.fn(), query: vi.fn(async () => ({ rows: [] })) };
    vi.spyOn(pool, "connect").mockImplementation(async () => client);
    store.apply.mockRejectedValue(new Error("PHASE8_BASELINE_MISMATCH"));
    await expect(runPhase8OperatorApply("4")).rejects.toThrow("PHASE8_BASELINE_MISMATCH");
    expect(client.release).toHaveBeenCalledTimes(1);
    expect(store.post).not.toHaveBeenCalled();
  });
});

describe("phase 8 operator CLI", () => {
  async function runCli(args: string[], waitForEnd = true) {
    const client = { release: vi.fn(), query: vi.fn(async () => ({ rows: [] })) };
    const fakePool = { connect: vi.fn(async () => client), end: vi.fn(async () => undefined) };
    const realDb = await import("../server/db");
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const argv = process.argv;
    const exitCode = process.exitCode;
    try {
      vi.resetModules();
      vi.doMock("../server/db", () => ({ ...realDb, pool: fakePool }));
      process.argv = [argv[0], "/srv/server/edge/stagedVoucherOperatorApply.ts", ...args];
      await import("../server/edge/stagedVoucherOperatorApply");
      if (waitForEnd) await vi.waitFor(() => expect(fakePool.end).toHaveBeenCalled());
      return {
        fakePool,
        exitCode: process.exitCode,
        log: printedLines(out.mock.calls),
        error: printedLines(err.mock.calls),
      };
    } finally {
      process.argv = argv;
      process.exitCode = exitCode;
      vi.doUnmock("../server/db");
      out.mockRestore();
      err.mockRestore();
    }
  }

  it("prints usage with exit code 2 when the sequence is missing or extra arguments are given", async () => {
    for (const args of [[], ["5", "extra"]]) {
      const run = await runCli(args, false);
      expect(run.error[0]).toContain("Usage: node --import tsx server/edge/stagedVoucherOperatorApply.ts");
      expect(run.exitCode).toBe(2);
      expect(run.fakePool.connect).not.toHaveBeenCalled();
      expect(run.fakePool.end).not.toHaveBeenCalled();
    }
  });

  it("prints the receipt and ends the pool on success", async () => {
    Object.assign(process.env, validEnv(11));
    store.apply.mockResolvedValue({ applied: true, sequence: "6" });
    const run = await runCli(["6"]);
    expect(run.log).toEqual(['{"phase":8,"result":{"applied":true,"sequence":"6"}}']);
    expect(run.exitCode).toBeUndefined();
    expect(store.apply.mock.calls[0][1]).toMatchObject({ companyId: 11, sequence: "6" });
  });

  it("reports an Error refusal with exit code 1 and still ends the pool", async () => {
    const run = await runCli(["0"]);
    expect(run.error).toEqual(["PHASE8_APPLY_REFUSED PHASE8_SEQUENCE_INVALID"]);
    expect(run.exitCode).toBe(1);
    expect(store.apply).not.toHaveBeenCalled();
  });

  it("reports a non-Error rejection as its string form", async () => {
    Object.assign(process.env, validEnv(11));
    store.apply.mockRejectedValue("store offline");
    const run = await runCli(["8"]);
    expect(run.error).toEqual(["PHASE8_APPLY_REFUSED store offline"]);
    expect(run.exitCode).toBe(1);
    expect(run.log).toEqual([]);
  });
});
