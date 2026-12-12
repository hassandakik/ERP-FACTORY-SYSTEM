import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("literal full workbook export is registered before the container detail matcher", () => {
  const source = readFileSync(new URL("../server/routes/containerRoutes.ts", import.meta.url), "utf8");
  const documents = source.indexOf("registerContainerDocumentsRoutes(app);");
  const crud = source.indexOf("registerContainerCrudRoutes(app);");
  assert.ok(documents >= 0 && documents < crud);
});
