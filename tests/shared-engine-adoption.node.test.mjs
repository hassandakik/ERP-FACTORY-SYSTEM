import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSharedEngineAdoption } from "../scripts/lib/shared-engine-adoption.mjs";

const engine = "server/services/engine.ts";
const required = "server/routes/report.ts";
const makeRecord = (file, imports = [], category = "application") => ({ file, imports, category });
const catalog = [{ key: "fixture", file: engine, required: [required] }];

test("canonical engine audit distinguishes direct runtime, type-only and missing consumers", () => {
  const records = [
    makeRecord(engine),
    makeRecord(required, [{ target: engine, type: "static" }]),
    makeRecord("server/routes/read.ts", [{ target: engine, type: "type" }]),
    makeRecord("server/routes/both.ts", [
      { target: engine, type: "static" },
      { target: engine, type: "type" },
    ]),
    makeRecord("tests/report.test.ts", [{ target: engine, type: "static" }], "test"),
  ];
  const report = buildSharedEngineAdoption(records, catalog);
  assert.deepEqual(report.missingEngines, []);
  assert.deepEqual(report.missingRequiredEdges, []);
  assert.deepEqual(report.entries[0].directRuntimeConsumers, ["server/routes/both.ts", required]);
  assert.deepEqual(report.entries[0].directTypeOnlyConsumers, ["server/routes/read.ts"]);
});

test("missing canonical engines and type-only replacements cannot pass required runtime edge checks", () => {
  const report = buildSharedEngineAdoption([makeRecord(required, [{ target: engine, type: "type" }])], catalog);
  assert.deepEqual(report.missingEngines, [engine]);
  assert.deepEqual(report.missingRequiredEdges, [{ engine, consumer: required }]);
});
