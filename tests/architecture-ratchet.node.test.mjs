import assert from "node:assert/strict";
import { test } from "node:test";
import { measureSource } from "../scripts/lib/architecture-metrics.mjs";
import { graphReport } from "../scripts/lib/architecture-ranking.mjs";
import { comparableCensusGaps, compareArchitecture } from "../scripts/lib/architecture-ratchet.mjs";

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
const measured = (file, source) => ({ file, category: "application", ...measureSource(file, source) });
const measuredReport = (records) => ({ records, graph: graphReport(records) });

test("adding a parameter increases existing debt even when the body is unchanged", () => {
  const file = "server/worker.ts";
  const before = measuredReport([measured(file, "function work(a, b, c, d, e, f) { return a; }")]);
  const after = measuredReport([measured(file, "function work(a, b, c, d, e, f, g) { return a; }")]);
  assert.deepEqual(compareArchitecture(before, after, targets), [
    { file, metric: "parameters:max", before: 1, after: 2 },
    { file, metric: "parameters:total", before: 1, after: 2 },
  ]);
});

test("a matching body shape cannot hide deeper nesting or cognitive complexity", () => {
  const file = "server/worker.ts";
  const before = measuredReport([
    measured(file, "function work() { return ((a ? b : c) ? d : e) ? f : ((g ? h : i) ? j : (k ? l : m)); }"),
  ]);
  const after = measuredReport([
    measured(file, "function work() { return a ? b : c ? d : e ? f : g ? h : i ? j : k ? l : m; }"),
  ]);
  assert.deepEqual(compareArchitecture(before, after, targets), [
    { file, metric: "cognitiveEstimate:count", before: 0, after: 1 },
    { file, metric: "cognitiveEstimate:max", before: 0, after: 6 },
    { file, metric: "cognitiveEstimate:total", before: 0, after: 6 },
    { file, metric: "maxNesting:count", before: 0, after: 1 },
    { file, metric: "maxNesting:max", before: 0, after: 2 },
    { file, metric: "maxNesting:total", before: 0, after: 2 },
  ]);
});

test("a normalized copy of a long function cannot claim the original's debt", () => {
  const original = "server/worker.ts";
  const copy = "server/another-worker.ts";
  const longFunction = (name, callback) => {
    const body = Array.from({ length: 80 }, (_, line) => `  ${callback}(${line});`).join("\n");
    return `function ${name}(${callback}) {\n${body}\n}`;
  };
  const source = longFunction("work", "run");
  const before = measuredReport([measured(original, source)]);
  const after = measuredReport([measured(copy, longFunction("duplicate", "invoke")), measured(original, source)]);
  assert.deepEqual(compareArchitecture(before, after, targets), [
    { file: copy, metric: "lines:count", before: 0, after: 1 },
    { file: copy, metric: "lines:max", before: 0, after: 7 },
    { file: copy, metric: "lines:total", before: 0, after: 7 },
  ]);
});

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

test("renaming an ordinary module to a numbered filename introduces naming debt", () => {
  const old = "server/worker.ts";
  const file = "server/workerPart2.ts";
  const before = report([row(old)]);
  const after = report([row(file)]);
  assert.deepEqual(compareArchitecture(before, after, targets, { renames: new Map([[old, file]]) }), [
    { file, metric: "numbered-filename", before: 0, after: 1 },
  ]);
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

test("the architecture-exceptions section of config/ratchets.json is valid today", async () => {
  const { validateExceptions } = await import("../scripts/lib/architecture-ratchet.mjs");
  const { readRatchet } = await import("../scripts/lib/ratchets.mjs");
  assert.deepEqual(validateExceptions(readRatchet("architecture-exceptions")).errors, []);
});

test("only the merge base may hold unparsed files, which are then compared as new", () => {
  const census = (commit, parseErrors, extra = {}) => ({
    commit,
    dirty: false,
    skipped: [],
    summary: { parseErrorFiles: parseErrors.length },
    records: [{ file: "scripts/broken.mjs", parseErrors }],
    ...extra,
  });
  const broken = [{ code: 1127, start: 10 }];
  assert.deepEqual(comparableCensusGaps(census("base", broken), census("head", [])), ["scripts/broken.mjs"]);
  assert.deepEqual(comparableCensusGaps(census("base", []), census("head", [])), []);
  assert.throws(
    () => comparableCensusGaps(census("base", []), census("head", broken)),
    /Incomplete architecture census at head/
  );
  assert.throws(() => comparableCensusGaps(census("base", [], { dirty: true }), census("head", [])), /at base/);
  assert.throws(() => comparableCensusGaps(census("base", []), census("head", [], { skipped: ["x"] })), /at head/);
});
