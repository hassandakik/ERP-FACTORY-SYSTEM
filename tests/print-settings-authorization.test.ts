import { describe, expect, it } from "vitest";
import { isViewOnlyWriteBlocked } from "../server/services/security/viewOnlyWritePolicy";
import { isCreateOnlyWriteBlocked } from "../server/services/security/createOnlyWritePolicy";
import { isCreateOnlyClientWriteBlocked } from "../client/src/lib/createOnlyRequestGuard";
import { PRINT_SETTINGS_AUTHORIZATION_PATH } from "../shared/printSettingsAuthorization";

describe("print settings credential transport", () => {
  it("allows only the specific non-business credential check for restricted users", () => {
    expect(isViewOnlyWriteBlocked("View Only", "POST", PRINT_SETTINGS_AUTHORIZATION_PATH)).toBe(false);
    expect(isCreateOnlyWriteBlocked("Create Only", "POST", PRINT_SETTINGS_AUTHORIZATION_PATH)).toBe(false);
    expect(isCreateOnlyClientWriteBlocked("Create Only", "POST", PRINT_SETTINGS_AUTHORIZATION_PATH)).toBe(false);
    for (const path of [
      "/api/factory/admin-verify",
      `${PRINT_SETTINGS_AUTHORIZATION_PATH}/other`,
      "/api/factory/settings",
    ]) {
      expect(isViewOnlyWriteBlocked("View Only", "POST", path)).toBe(true);
      expect(isCreateOnlyWriteBlocked("Create Only", "POST", path)).toBe(true);
      expect(isCreateOnlyClientWriteBlocked("Create Only", "POST", path)).toBe(true);
    }
  });
});
