import { describe, expect, it } from "vitest";

import { compare, parseTscOutput } from "../scripts/audit-test-typecheck-ratchet.mjs";

describe("test type-check ratchet", () => {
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

  it("fails a rise or a new file and reports a fall as a drawdown", () => {
    const { regressions, drawdowns } = compare({ "a.ts": 2, "b.ts": 1 }, { "a.ts": 3, "c.ts": 1 });
    expect(regressions).toEqual([
      { file: "a.ts", baseline: 2, actual: 3 },
      { file: "c.ts", baseline: 0, actual: 1 },
    ]);
    expect(drawdowns).toEqual([{ file: "b.ts", baseline: 1, actual: 0 }]);
  });
});
