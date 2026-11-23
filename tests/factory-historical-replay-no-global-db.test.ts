import { describe, expect, it } from "vitest";
import { resolve } from "node:path";
import { readModuleFamily } from "../scripts/lib/readModuleFamily.mjs";

describe("Historical Replay transaction executor", () => {
  it("uses the transaction executor throughout the final apply path", () => {
    const source = readModuleFamily(
      resolve(process.cwd(), "server/services/factory/historical-replay/exactApplyFinal.ts")
    );
    expect(source).toContain("const executor = client as unknown as ReplayQueryExecutor");
    expect(source).toContain("buildExactHistoricalReplayScopeInternal");
    expect(source).toContain("loadReplayAuthoritativeInputDigest(executor");
    expect(source).not.toContain("await pool.query(");
  });
});
