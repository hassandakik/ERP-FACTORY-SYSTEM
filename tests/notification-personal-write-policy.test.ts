import { describe, expect, it } from "vitest";
import { isViewOnlyWriteBlocked } from "../server/services/security/viewOnlyWritePolicy";
import { isCreateOnlyWriteBlocked } from "../server/services/security/createOnlyWritePolicy";
import { isCreateOnlyClientWriteBlocked } from "../client/src/lib/createOnlyRequestGuard";

const policies = [
  {
    name: "View Only server",
    blocked: (method: string, path: string) => isViewOnlyWriteBlocked("View Only", method, path),
  },
  {
    name: "Create Only server",
    blocked: (method: string, path: string) => isCreateOnlyWriteBlocked("Create Only", method, path),
  },
  {
    name: "Create Only client",
    blocked: (method: string, path: string) => isCreateOnlyClientWriteBlocked("Create Only", method, path),
  },
];

describe.each(policies)("$name personal notification access", ({ blocked }) => {
  it.each([
    ["POST", "/api/notifications/42/read"],
    ["POST", "/api/notifications/read-all"],
    ["POST", "/api/notifications/push/subscribe"],
    ["POST", "/api/notifications/push/unsubscribe"],
    ["POST", "/api/notifications/push/disable-all"],
    ["PUT", "/api/notifications/push/preferences"],
  ])("allows the personal action %s %s", (method, path) => {
    expect(blocked(method, path)).toBe(false);
  });

  it.each([
    ["PUT", "/api/notification-rules"],
    ["POST", "/api/intercompany-requests/42/approve"],
    ["POST", "/api/intercompany-requests/42/dismiss"],
    ["POST", "/api/vouchers"],
    ["PUT", "/api/vouchers/42"],
    ["DELETE", "/api/vouchers/42"],
    ["POST", "/api/notifications"],
    ["DELETE", "/api/notifications/42"],
    ["PUT", "/api/notifications/42/read"],
    ["POST", "/api/notifications/0/read"],
    ["POST", "/api/notifications/not-an-id/read"],
    ["POST", "/api/notifications/read-all/delete"],
    ["POST", "/api/notifications/push/preferences"],
    ["PUT", "/api/notifications/push/subscribe"],
    ["POST", "/api/notifications/push/subscribe/admin"],
    ["POST", "/api/notifications/push/disable-all/"],
  ])("keeps the business or unrecognised action blocked: %s %s", (method, path) => {
    expect(blocked(method, path)).toBe(true);
  });
});
