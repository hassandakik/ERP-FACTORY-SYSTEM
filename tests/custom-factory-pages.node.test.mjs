import test from "node:test";
import assert from "node:assert/strict";
import { applyCustomFactoryPageRestriction, validCustomFactoryPages } from "../shared/customFactoryPages.ts";

test("shared factory access intersects existing access and never allows an empty list as full access", () => {
  const raw = "factory/raw-materials";
  const overview = "factory/production-report";
  assert.deepEqual(applyCustomFactoryPageRestriction([], undefined), { fullAccess: true, pageKeys: [] });
  assert.deepEqual(applyCustomFactoryPageRestriction([], []), { fullAccess: false, pageKeys: [] });
  assert.deepEqual(applyCustomFactoryPageRestriction([], [raw]), { fullAccess: false, pageKeys: [raw] });
  assert.deepEqual(applyCustomFactoryPageRestriction([overview], [raw]), { fullAccess: false, pageKeys: [] });
  assert.equal(validCustomFactoryPages([raw]), true);
  assert.equal(validCustomFactoryPages([raw, raw]), false);
  assert.equal(validCustomFactoryPages(["factory/cost-centers"]), false);
});
