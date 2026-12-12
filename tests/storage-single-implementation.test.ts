import { describe, expect, it } from "vitest";

import { storage } from "../server/storage";
import * as authStorage from "../server/storage/auth";
import * as permissionStorage from "../server/storage/accounting/permissions";
import * as accountingSystemSettings from "../server/storage/accounting/system-settings";
import * as systemSettings from "../server/storage/system-settings";

// server/storage.ts spreads ten modules into one object, so a name exported by
// two modules is silently resolved by spread order. Each of these names used to
// have two implementations; editing the shadowed copy compiled and did nothing,
// and the two parent-company caches could disagree after setParentCompanyId.
describe("storage members with a single implementation", () => {
  it("resolves system settings and the parent-company cache to one module", () => {
    for (const name of ["getSystemSetting", "setSystemSetting", "getParentCompanyId", "setParentCompanyId"] as const) {
      expect(storage[name], name).toBe(systemSettings[name]);
      expect(authStorage[name], name).toBe(systemSettings[name]);
      expect(accountingSystemSettings[name], name).toBe(systemSettings[name]);
    }
  });

  it("resolves role permissions and ERP page access to one module", () => {
    for (const name of [
      "getRoleFeaturePermissions",
      "getRoleFeaturePermission",
      "upsertRoleFeaturePermission",
      "bulkUpsertRoleFeaturePermissions",
      "getErpUserPageAccess",
      "setErpUserPageAccess",
      "getErpUserHiddenCostFields",
      "setErpUserHiddenCostFields",
    ] as const) {
      expect(storage[name], name).toBe(permissionStorage[name]);
      expect(authStorage[name], name).toBe(permissionStorage[name]);
    }
  });

  it("no longer exposes members nothing calls", () => {
    expect("deleteLocation" in storage).toBe(false);
    expect("upsertLocationPrice" in storage).toBe(false);
  });
});
