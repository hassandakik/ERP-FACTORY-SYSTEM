import assert from "node:assert/strict";
import { test } from "node:test";
import { compareArchitecture } from "../scripts/lib/architecture-ratchet.mjs";

const targets = { functionWarning: 75, cyclomaticComplexity: 10, cognitiveComplexity: 15, nesting: 4, parameters: 5 };
const fn = (lines) => ({ lines, cyclomatic: 1, cognitiveEstimate: 0, maxNesting: 0, parameters: 0 });
const row = (file, lines = 1, imports = []) => ({ file, category: "application", functions: [fn(lines)], imports });
const report = (records, runtimeCycles = [], exact = []) => ({ records, graph: { runtimeCycles, duplicates: { exact } } });

test("existing debt cannot grow even when another module improves", () => {
  const before = report([row("server/a.ts", 100), row("server/b.ts", 100)]);
  const after = report([row("server/a.ts", 101), row("server/b.ts", 75)]);
  const findings = compareArchitecture(before, after, targets);
  assert.equal(findings.length, 2);
  assert.ok(findings.every((f) => f.file === "server/a.ts"));
  assert.deepEqual(compareArchitecture(before, before, targets), []);
});

test("new complex modules and numbered filenames cannot inherit old debt", () => {
  const findings = compareArchitecture(report([]), report([row("server/workerPart2.ts", 90)]), targets);
  assert.ok(findings.some((f) => f.metric === "numbered-filename"));
  assert.ok(findings.some((f) => f.metric === "lines:max"));
});

test("new runtime cycles and cross-layer imports are rejected, type imports are not", () => {
  const a = "server/a.ts", b = "shared/b.ts";
  const before = report([row(a), row(b)]);
  const after = report([row(a, 1, [{ target: b, type: "static" }]), row(b, 1, [{ target: a, type: "static" }])], [[a, b]]);
  const findings = compareArchitecture(before, after, targets);
  assert.equal(findings.filter((f) => f.metric === "runtime-cycle-edge").length, 2);
  assert.equal(findings.filter((f) => f.metric === "cross-layer-runtime-edge").length, 1);
  assert.deepEqual(compareArchitecture(before, report([row(b, 1, [{ target: a, type: "type" }])]), targets), []);
});

test("exact clone debt is tracked per participating module", () => {
  const a = "server/a.ts", b = "server/b.ts";
  const rows = [row(a), row(b)];
  const findings = compareArchitecture(report(rows), report(rows, [], [[{ file: a }, { file: b }]]), targets);
  assert.equal(findings.filter((f) => f.metric === "exact-clone-pair-debt").length, 2);
});
