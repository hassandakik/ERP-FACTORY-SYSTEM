import test from "node:test";
import assert from "node:assert/strict";
import { createPermissionMapCache } from "../server/services/security/permissionMapCache.ts";

test("permission cache separates roles and companies and invalidates all roles of the member", async () => {
  const cache = createPermissionMapCache({ ttlMs: 60000 });
  const read = (company, role, enabled) =>
    cache.userFeatureOverrides(company, "u", async () => [{ featureKey: "mod_erp", enabled }], role);
  assert.equal((await read(1, "Normal User", true))[0].enabled, true);
  assert.equal((await read(1, "Manager", false))[0].enabled, false);
  assert.equal((await read(2, "Normal User", false))[0].enabled, false);
  cache.invalidate({ companyId: 1, userId: "u" });
  assert.equal((await read(1, "Normal User", false))[0].enabled, false);
  assert.equal((await read(1, "Manager", true))[0].enabled, true);
  assert.equal((await read(2, "Normal User", true))[0].enabled, false);
});
