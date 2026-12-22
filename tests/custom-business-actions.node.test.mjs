import assert from "node:assert/strict";
import test from "node:test";
import {
  customBusinessCapabilities,
  validCustomBusinessGrants,
  verifiedCustomAction,
} from "../shared/customBusinessActions.ts";
import { readFileSync } from "node:fs";

const mix = { resource: "factory.mix_batches", action: "delete", days: 7 };

test("strict action grants validate supported operations, limits and duplicates", () => {
  assert.equal(validCustomBusinessGrants([mix]), true);
  assert.equal(validCustomBusinessGrants([{ ...mix, days: null }]), true);
  for (const days of [undefined, 0, -2, 1.5, Infinity])
    assert.equal(validCustomBusinessGrants([{ ...mix, days }]), false);
  assert.equal(validCustomBusinessGrants([mix, mix]), false);
  assert.equal(validCustomBusinessGrants([{ ...mix, resource: "erp.vouchers" }]), false);
  assert.equal(validCustomBusinessGrants([{ resource: "erp.suppliers", action: "create", days: 7 }]), false);
  assert.equal(validCustomBusinessGrants([{ resource: "erp.suppliers", action: "create" }]), true);
});

test("unknown, alternative and overlapping routes cannot borrow a grant", () => {
  assert.equal(verifiedCustomAction(["DELETE /api/factory/mix-batches/:id#1"], false)?.resource, mix.resource);
  for (const id of [
    "POST /api/factory/mix-batches/:id/reverse#1",
    "DELETE /api/factory/containers/:id#1",
    "POST /api/vouchers/bulk-delete#1",
    "POST /api/offline/browser-sync/operations#1",
    "POST /api/factory/mix-batches/:id/finalize#1",
  ])
    assert.equal(verifiedCustomAction([id], false), null);
  assert.equal(verifiedCustomAction(["DELETE /api/factory/mix-batches/:id#1"], true), null);
  assert.equal(
    verifiedCustomAction(["DELETE /api/factory/mix-batches/:id#1", "DELETE /api/factory/:resource/:id#1"], false),
    null
  );
  assert.equal(verifiedCustomAction([], false), null);
});

test("the supported catalog contains no protected settings or voucher grant, and every signature exists", () => {
  const manifest = JSON.parse(readFileSync("config/route-access-manifest.json", "utf8"));
  for (const capability of customBusinessCapabilities) {
    assert.ok(manifest.routes.some((route) => route.id.replace(/#\d+$/, "") === capability.signature));
    assert.ok(!capability.resource.startsWith("system."));
    if (capability.action === "create") {
      assert.ok(
        manifest.routes
          .filter((route) => route.id.replace(/#\d+$/, "") === capability.signature)
          .every((route) => route.guards.includes("createOnlyVerifiedCreate"))
      );
    }
  }
});
