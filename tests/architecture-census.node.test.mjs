import assert from "node:assert/strict";
import { test } from "node:test";
import { measureSource, findCycles } from "../scripts/lib/architecture-metrics.mjs";
import { graphReport, rankFiles } from "../scripts/lib/architecture-ranking.mjs";
import { readSourceLinePolicy } from "../scripts/audit-file-lines.mjs";

test("AST metrics isolate nested functions and track dependencies", () => {
  const r = measureSource("fixture.ts", 'import type { X } from "./x";\nimport { y } from "./y";\nfunction outer(a: X) { if (a) { const inner = () => { if (y) return 1; return 0; }; return inner(); } return 0; }\nconst lazy = import("./z");');
  assert.equal(r.parseErrors.length, 0);
  assert.equal(r.functions.find((f) => f.name === "outer").cyclomatic, 2);
  assert.equal(r.functions.find((f) => f.name === "inner").cyclomatic, 2);
  assert.deepEqual(r.imports.map((i) => i.type), ["type","static","dynamic"]);
});

test("strongly connected components include self cycles, not isolated nodes", () => {
  assert.deepEqual(findCycles(["a","b","c","d"], [["a","b"],["b","a"],["b","c"],["d","d"]]), [["a","b"],["d"]]);
});

test("graph separates runtime and type-only cycles and ranks application files", () => {
  const fixture = (file, target, type) => ({ file, category: "application", lines: 510, functions: [], classes: [], cloneCandidates: [], imports: [{ target, type }] });
  const files = [fixture("server/a.ts","server/b.ts","type"),fixture("server/b.ts","server/a.ts","static")];
  const graph = graphReport(files);
  assert.equal(graph.cycles.length, 1);
  assert.equal(graph.runtimeCycles.length, 0);
  assert.equal(files[0].incoming, 1);
  assert.equal(rankFiles(files, readSourceLinePolicy()).length, 2);
});
