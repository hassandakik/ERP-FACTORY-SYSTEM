import { describe, expect, it } from "vitest";
import { resolve } from "node:path";
import { readModuleFamily } from "../scripts/lib/readModuleFamily.mjs";

describe("Historical Replay one-use token requirement", () => {
  it("fails closed without token hash and atomic commit callback", () => {
    const source = readModuleFamily(
      resolve(process.cwd(), "server/services/factory/historical-replay/exactApplyFinal.ts")
    );
    expect(source).toContain("!tokenHash || !issuedByUserId || !onCommit");
    expect(source).toContain("factory_replay_consumed_tokens");
    expect(source).toContain("ON CONFLICT (token_hash) DO NOTHING");
  });
});
