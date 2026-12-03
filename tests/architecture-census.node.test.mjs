import assert from "node:assert/strict";
import { test } from "node:test";
import "./shared-engine-candidates.node.test.mjs";
import "./shared-engine-adoption.node.test.mjs";
import { measureSource, findCycles } from "../scripts/lib/architecture-metrics.mjs";
import { graphReport, rankFiles } from "../scripts/lib/architecture-ranking.mjs";
import { readSourceLinePolicy } from "../scripts/audit-file-lines.mjs";

test("AST metrics isolate nested functions and track dependencies", () => {
  const r = measureSource(
    "fixture.ts",
    'import type { X } from "./x";\nimport { y } from "./y";\nfunction outer(a: X) { if (a) { const inner = () => { if (y) return 1; return 0; }; return inner(); } return 0; }\nconst lazy = import("./z");'
  );
  assert.equal(r.parseErrors.length, 0);
  assert.equal(r.functions.find((f) => f.name === "outer").cyclomatic, 2);
  assert.equal(r.functions.find((f) => f.name === "inner").cyclomatic, 2);
  assert.deepEqual(
    r.imports.map((i) => i.type),
    ["type", "static", "dynamic"]
  );
});

test("strongly connected components include self cycles, not isolated nodes", () => {
  assert.deepEqual(
    findCycles(
      ["a", "b", "c", "d"],
      [
        ["a", "b"],
        ["b", "a"],
        ["b", "c"],
        ["d", "d"],
      ]
    ),
    [["a", "b"], ["d"]]
  );
});

test("graph separates runtime and type-only cycles and ranks application files", () => {
  const fixture = (file, target, type) => ({
    file,
    category: "application",
    lines: 510,
    functions: [],
    classes: [],
    cloneCandidates: [],
    imports: [{ target, type }],
  });
  const files = [fixture("server/a.ts", "server/b.ts", "type"), fixture("server/b.ts", "server/a.ts", "static")];
  const graph = graphReport(files);
  assert.equal(graph.cycles.length, 1);
  assert.equal(graph.runtimeCycles.length, 0);
  assert.equal(files[0].incoming, 1);
  assert.equal(rankFiles(files, readSourceLinePolicy()).length, 2);
});

test("inline type-only imports and exports are not runtime edges", () => {
  const r = measureSource(
    "fixture.ts",
    'import { type A, type B } from "./a";\nimport { type C, d } from "./c";\nexport { type E } from "./e";\nexport { f } from "./f";'
  );
  assert.deepEqual(
    r.imports.map((i) => [i.specifier, i.type]),
    [
      ["./a", "type"],
      ["./c", "static"],
      ["./e", "type"],
      ["./f", "static"],
    ]
  );
});

test("functions carry a body shape that survives renames and reformatting", () => {
  const a = measureSource("a.ts", "function total(rows) {\n  return rows.reduce((s, r) => s + r.amount, 0);\n}");
  const b = measureSource(
    "b.ts",
    "export const sum = function (items) { return items.reduce((acc, item) => acc + item.amount, 0); };"
  );
  assert.equal(a.functions[0].shape, b.functions[0].shape);
  assert.ok(!("tokens" in a.functions[0]));
});

test("census resolves Node built-ins, stylesheets and declared packages", async () => {
  const { census } = await import("../scripts/audit-architecture-census.mjs");
  const report = census(process.cwd(), readSourceLinePolicy(), { historyLimit: 0 });
  const byResolution = {};
  for (const r of report.records)
    for (const i of r.imports) byResolution[i.resolution] = (byResolution[i.resolution] ?? 0) + 1;
  assert.ok(byResolution.builtin > 1000);
  assert.ok(byResolution.asset > 50);
  // Remaining unresolved specifiers are browser URLs evaluated inside a page or
  // packages installed only by a nested toolchain; keep the list small and explicit.
  assert.ok(byResolution.unresolved <= 10, "unexpected unresolved imports: " + byResolution.unresolved);
});

test("body shape ignores Prettier rewrap punctuation but not logic", () => {
  const a = measureSource("a.ts", "function f() { return g({ a, b }) }");
  const b = measureSource("b.ts", "function f() {\n  return g({\n    a,\n    b,\n  });\n}");
  const c = measureSource("c.ts", "function f() { return g({ a, b }) || h() }");
  assert.equal(a.functions[0].shape, b.functions[0].shape);
  assert.notEqual(a.functions[0].shape, c.functions[0].shape);
});

test("body shape ignores Prettier's JSX rewrap but not changed text or markup", () => {
  const one = "function View({ busy }) { return <p><Icon /> Refresh prices at {time} now</p>; }";
  const wrapped =
    'function View({ busy }) {\n  return (\n    <p>\n      <Icon />{" "}\n      Refresh prices at {time}\n      now\n    </p>\n  );\n}';
  const reworded = "function View({ busy }) { return <p><Icon /> Reload prices at {time} now</p>; }";
  const remarked = "function View({ busy }) { return <p><Icon /> Refresh prices at <b>{time}</b> now</p>; }";
  const shape = (name, text) => measureSource(name, text).functions[0].shape;
  assert.equal(shape("a.tsx", one), shape("b.tsx", wrapped));
  assert.notEqual(shape("a.tsx", one), shape("c.tsx", reworded));
  assert.notEqual(shape("a.tsx", one), shape("d.tsx", remarked));
});
