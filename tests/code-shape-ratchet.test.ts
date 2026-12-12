import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { compare, measure, measureItems, thresholdViolations } from "../scripts/audit-code-shape-ratchet.mjs";
import { measureShapeSource } from "../scripts/lib/code-shape-metrics.mjs";

// Small thresholds keep the fixtures short; the gate itself reads its own from config/ratchets.json.
const SMALL = { functionLines: 5, cyclomatic: 3, jsxProps: 3, hookReturnKeys: 3 };

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function fixture(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "code-shape-"));
  roots.push(root);
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  }
  return root;
}

describe("code shape metrics", () => {
  it("measures function length including nested callbacks", () => {
    const text = ["function long() {", "  a();", "  b();", "  c();", "  d();", "}", "const short = () => 1;"].join(
      "\n"
    );
    expect(measureShapeSource("a.ts", text, SMALL)["long-functions"]).toEqual([{ name: "long", line: 1, size: 6 }]);
  });

  it("counts each function's own decisions, not those of nested functions", () => {
    const text = [
      "export function busy(a: number, b?: number) {",
      "  if (a > 1 && b) return 1;",
      "  for (const x of [a]) { if (x) continue; }",
      "  const inner = () => (a ? b ?? 2 : 3) || 4;",
      "  return inner();",
      "}",
    ].join("\n");
    const found = measureShapeSource("a.ts", text, SMALL)["complex-functions"];
    // busy: 1 + if + && + for-of + inner if = 5. inner: 1 + ?: + ?? + || = 4.
    expect(found).toEqual([
      { name: "busy", line: 1, size: 5 },
      { name: "inner", line: 4, size: 4 },
    ]);
  });

  it("counts JSX attributes, with a spread as one", () => {
    const text = [
      "export const A = (p: Record<string, unknown>) => (",
      "  <div>",
      "    <Wide a={1} b={2} c={3} {...p} />",
      "    <Narrow a={1} b={2} c={3}>x</Narrow>",
      "  </div>",
      ");",
    ].join("\n");
    expect(measureShapeSource("a.tsx", text, SMALL)["jsx-props"]).toEqual([{ name: "Wide", line: 3, size: 4 }]);
  });

  it("measures object literals returned by hooks only", () => {
    const text = [
      "export function useBag() {",
      "  const helper = () => ({ a: 1, b: 2, c: 3, d: 4, e: 5 });",
      "  return { a: 1, b: 2, c: 3, ...helper() } as const;",
      "}",
      "export const useArrow = () => ({ a: 1, b: 2, c: 3, d: 4 });",
      "export const useSmall = () => ({ a: 1 });",
      "export function notAHook() { return { a: 1, b: 2, c: 3, d: 4 }; }",
    ].join("\n");
    expect(measureShapeSource("a.ts", text, SMALL)["hook-return-bags"]).toEqual([
      { name: "useBag", line: 1, size: 4 },
      { name: "useArrow", line: 5, size: 4 },
    ]);
  });

  it("scans application files only, skipping tests and declaration files", () => {
    const bag = "export const useBag = () => ({ a: 1, b: 2, c: 3, d: 4 });\n";
    const root = fixture({
      "client/src/useBag.ts": bag,
      "client/src/useBag.test.ts": bag,
      "server/types.d.ts": bag,
      "tests/useBag.ts": bag,
      "shared/useBag.tsx": bag,
    });
    expect(Object.keys(measureItems(root, SMALL)["hook-return-bags"])).toEqual([
      "client/src/useBag.ts",
      "shared/useBag.tsx",
    ]);
    expect(measure(root, SMALL)["hook-return-bags"]).toEqual({
      "client/src/useBag.ts": { count: 1, max: 4 },
      "shared/useBag.tsx": { count: 1, max: 4 },
    });
  });
});

describe("code shape ratchet", () => {
  const empty = { "long-functions": {}, "complex-functions": {}, "jsx-props": {}, "hook-return-bags": {} };

  it("fails a new file, a higher count and a higher max; reports falls as drawdowns", () => {
    const baseline = {
      ...empty,
      "long-functions": {
        "a.ts": { count: 2, max: 200 },
        "b.ts": { count: 1, max: 150 },
        "d.ts": { count: 1, max: 130 },
      },
    };
    const actual = {
      ...empty,
      "long-functions": {
        "a.ts": { count: 2, max: 210 },
        "b.ts": { count: 2, max: 140 },
        "c.ts": { count: 1, max: 121 },
      },
    };
    const { regressions, drawdowns } = compare(baseline, actual);
    expect(regressions.map((r: { file: string }) => r.file)).toEqual(["a.ts", "b.ts", "c.ts"]);
    expect(regressions[2]).toEqual({
      metric: "long-functions",
      file: "c.ts",
      baseline: { count: 0, max: 0 },
      actual: { count: 1, max: 121 },
    });
    expect(drawdowns.map((d: { file: string }) => d.file)).toEqual(["b.ts", "d.ts"]);
  });

  it("refuses thresholds above the ceilings", () => {
    expect(thresholdViolations({ functionLines: 120, cyclomatic: 20, jsxProps: 15, hookReturnKeys: 25 })).toEqual([]);
    expect(thresholdViolations({ functionLines: 100, cyclomatic: 21, jsxProps: 15 })).toEqual([
      "thresholds.cyclomatic is 21; it must be an integer no higher than 20",
      "thresholds.hookReturnKeys is undefined; it must be an integer no higher than 25",
    ]);
  });
});
