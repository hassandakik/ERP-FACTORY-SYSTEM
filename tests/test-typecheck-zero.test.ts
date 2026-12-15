import { describe, expect, it } from "vitest";

import { evaluate, parseTscOutput } from "../scripts/verify-test-typecheck.mjs";

describe("test type-check zero rule", () => {
  it("counts errors per file from tsc output, ignoring continuation lines", () => {
    const output = [
      "tests/a.test.ts(3,5): error TS2322: Type 'string' is not assignable to type 'number'.",
      "  Type 'undefined' is not assignable to type 'string'.",
      "tests/a.test.ts(9,1): error TS2554: Expected 0 arguments, but got 1.",
      "server\\x.test.ts(1,1): error TS2339: Property 'y' does not exist on type 'X'.",
      "Found 3 errors in 2 files.",
    ].join("\n");
    expect(parseTscOutput(output)).toEqual({ "server/x.test.ts": 1, "tests/a.test.ts": 2 });
  });

  it("fails on a single type error: there is no baseline", () => {
    const verdict = evaluate({
      status: 2,
      output: "tests/a.test.ts(1,1): error TS2322: Type 'string' is not assignable to type 'number'.",
    });
    expect(verdict).toMatchObject({ ok: false, reason: "type-errors", total: 1 });
  });

  it("fails closed when tsc exits non-zero without reporting an error", () => {
    expect(evaluate({ status: 137, output: "Killed" })).toMatchObject({ ok: false, reason: "tsc-failed" });
  });

  it("passes only a clean run", () => {
    expect(evaluate({ status: 0, output: "" })).toMatchObject({ ok: true, total: 0 });
  });
});
