import { describe, expect, it } from "vitest";
import { PERMISSION_BY_KEY } from "../shared/permissionConfig";

const REQUIRED_PERMISSIONS = [
  "remote_support_view",
  "remote_support_mouse",
  "remote_support_keyboard",
  "remote_support_audit",
] as const;

describe("remote support permission contract", () => {
  it("registers four separately configurable remote support permissions", () => {
    for (const key of REQUIRED_PERMISSIONS) {
      expect(PERMISSION_BY_KEY[key], key).toMatchObject({
        key,
        group: "Remote Support",
        type: "action",
      });
    }
  });

  // Which routes require each permission is pinned against the live route stack by
  // tests/route-access-manifest.test.ts; the audit history's company scope by
  // tests/remote-support-audit-history-route.test.ts.
});
