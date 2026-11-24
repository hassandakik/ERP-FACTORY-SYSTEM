import assert from "node:assert/strict";
import { test } from "node:test";
import { compareArchitecture } from "../scripts/lib/architecture-ratchet.mjs";

const targets = { functionWarning: 75, cyclomaticComplexity: 10, cognitiveComplexity: 15, nesting: 4, parameters: 5 };
const fn = (lines) => ({ lines, cyclomatic: 1, cognitiveEstimate: 0, maxNesting: 0, parameters: 0 });
const row = (file, lines = 1, imports = []) => ({ file, category: "application", functions: [fn(lines)], imports });
const report = (records, runtimeCycles = [], exact = []) => ({
  records,
  graph: { runtimeCycles, duplicates: { exact } },
});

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
  const a = "server/a.ts",
    b = "shared/b.ts";
  const before = report([row(a), row(b)]);
  const after = report(
    [row(a, 1, [{ target: b, type: "static" }]), row(b, 1, [{ target: a, type: "static" }])],
    [[a, b]]
  );
  const findings = compareArchitecture(before, after, targets);
  assert.equal(findings.filter((f) => f.metric === "runtime-cycle-edge").length, 2);
  assert.equal(findings.filter((f) => f.metric === "cross-layer-runtime-edge").length, 1);
  assert.deepEqual(compareArchitecture(before, report([row(b, 1, [{ target: a, type: "type" }])]), targets), []);
});

test("exact clone debt is tracked per participating module", () => {
  const a = "server/a.ts",
    b = "server/b.ts";
  const rows = [row(a), row(b)];
  const findings = compareArchitecture(report(rows), report(rows, [], [[{ file: a }, { file: b }]]), targets);
  assert.equal(findings.filter((f) => f.metric === "exact-clone-pair-debt").length, 2);
});

const shaped = (shape, lines) => ({ ...fn(lines), shape });
const withFns = (file, functions, imports = []) => ({ file, category: "application", functions, imports });

test("moving an unchanged function to another module carries its debt", () => {
  const before = report([withFns("server/a.ts", [shaped("big", 120), shaped("small", 10)])]);
  const after = report([
    withFns("server/a.ts", [shaped("small", 10)]),
    withFns("server/aTotals.ts", [shaped("big", 124)]),
  ]);
  assert.deepEqual(compareArchitecture(before, after, targets), []);
});

test("moving a function and growing it is new debt in the destination", () => {
  const before = report([withFns("server/a.ts", [shaped("big", 120)])]);
  const after = report([withFns("server/a.ts", []), withFns("server/aTotals.ts", [shaped("big-edited", 130)])]);
  const findings = compareArchitecture(before, after, targets);
  assert.ok(findings.some((f) => f.file === "server/aTotals.ts" && f.metric === "lines:max"));
});

test("an in-place edit is compared with the function it replaced, not with moved ones", () => {
  const before = report([withFns("server/a.ts", [shaped("moved", 200), shaped("edited", 90)])]);
  const after = report([
    withFns("server/a.ts", [shaped("edited-v2", 95)]),
    withFns("server/b.ts", [shaped("moved", 200)]),
  ]);
  const findings = compareArchitecture(before, after, targets);
  assert.deepEqual(findings.map((f) => f.metric).sort(), ["lines:max", "lines:total"]);
});

test("renamed modules keep their debt, cycle edges and numbered-name history", () => {
  const a = "client/src/pages/FooPart1.ts",
    b = "client/src/pages/Foo.ts";
  const a2 = "client/src/pages/fooEditing.ts";
  const before = report(
    [withFns(a, [fn(100)], [{ target: b, type: "static" }]), withFns(b, [], [{ target: a, type: "static" }])],
    [[a, b]]
  );
  const after = report(
    [withFns(a2, [fn(100)], [{ target: b, type: "static" }]), withFns(b, [], [{ target: a2, type: "static" }])],
    [[a2, b]]
  );
  assert.ok(compareArchitecture(before, after, targets).length > 0, "without rename information the move looks new");
  assert.deepEqual(compareArchitecture(before, after, targets, { renames: new Map([[a, a2]]) }), []);
});

test("moving a member of an existing clone group is not new duplication", () => {
  const group = (files) => files.map((file) => ({ file, exact: "h1" }));
  const before = report(
    [withFns("server/a.ts", []), withFns("server/b.ts", [])],
    [],
    [group(["server/a.ts", "server/b.ts"])]
  );
  const moved = report(
    [withFns("server/a.ts", []), withFns("server/c.ts", [])],
    [],
    [group(["server/a.ts", "server/c.ts"])]
  );
  assert.deepEqual(compareArchitecture(before, moved, targets), []);
  const grown = report(
    [withFns("server/a.ts", []), withFns("server/b.ts", []), withFns("server/c.ts", [])],
    [],
    [group(["server/a.ts", "server/b.ts", "server/c.ts"])]
  );
  assert.equal(
    compareArchitecture(before, grown, targets).filter((f) => f.metric === "exact-clone-pair-debt").length,
    3
  );
});

test("exceptions must be exact, justified, independently reviewed and expiring", async () => {
  const { validateExceptions, applyExceptions } = await import("../scripts/lib/architecture-ratchet.mjs");
  const today = new Date("2026-11-24T00:00:00Z");
  const good = {
    file: "server/a.ts",
    metric: "lines:max",
    justification: "Single SQL statement builder whose clauses must stay in one transaction-scoped function.",
    owner: "alice",
    reviewedBy: "bob",
    expires: "2027-02-01",
  };
  assert.deepEqual(validateExceptions({ exceptions: [good] }, today).errors, []);
  const bad = validateExceptions(
    {
      exceptions: [
        { ...good, file: "server/**" },
        { ...good, file: "server/b.ts", reviewedBy: "alice" },
        { ...good, file: "server/c.ts", expires: "2026-01-01" },
        { ...good, file: "server/d.ts", expires: "2028-01-01" },
        { ...good, file: "server/e.ts", justification: "legacy" },
      ],
    },
    today
  ).errors;
  assert.equal(bad.length, 5);
  const { remaining, unused } = applyExceptions(
    [
      { file: "server/a.ts", metric: "lines:max" },
      { file: "server/a.ts", metric: "lines:total" },
    ],
    [good]
  );
  assert.deepEqual(remaining, [{ file: "server/a.ts", metric: "lines:total" }]);
  assert.deepEqual(unused, []);
});
