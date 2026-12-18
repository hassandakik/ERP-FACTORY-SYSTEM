import { describe, expect, it } from "vitest";
import { buildPermissionMap, canAccess } from "../server/lib/permissionHelpers";
import { PERMISSION_CATALOG } from "@shared/permissionConfig";
import { FEATURE_KEYS } from "@shared/schema";
import {
  USER_OVERRIDE_ELIGIBLE_ROLES,
  USER_OVERRIDE_MAX_ENTRIES,
  USER_OVERRIDE_NEVER_GRANTED_KEYS,
  applicableUserOverrides,
  applyUserFeatureOverrides,
  applyUserOverridesToErpPageKeys,
  isUserOverrideEligibleRole,
  mergeUserOverridesIntoRows,
  parseUserFeatureOverrides,
  userOverrideCatalog,
  userOverrideIneligibleReason,
  userOverrideRefusal,
  userOverrideRefusalMessage,
} from "@shared/userAccessOverrides";

function decide(
  role: string,
  key: string,
  roleRows: Array<{ featureKey: string; enabled: boolean }>,
  overrides: Parameters<typeof applyUserFeatureOverrides>[2] = []
) {
  const roleMap = buildPermissionMap(
    roleRows.map((row) => ({ ...row, role })),
    role
  );
  return canAccess(role, key, applyUserFeatureOverrides(roleMap, role, overrides));
}

describe("individual access eligibility", () => {
  it("applies to operational roles only; Admin, Developer and POS keep their access unchanged", () => {
    expect([...USER_OVERRIDE_ELIGIBLE_ROLES].sort()).toEqual(
      ["Create Only", "ERP Tester", "Manager", "Normal User", "Owner", "View Only"].sort()
    );
    expect(userOverrideIneligibleReason("Admin")).toBe("system_role");
    expect(userOverrideIneligibleReason("Developer")).toBe("system_role");
    expect(userOverrideIneligibleReason("POS")).toBe("pos_role");
    expect(userOverrideIneligibleReason("Unknown")).toBe("unknown_role");
    expect(userOverrideIneligibleReason(null)).toBe("unknown_role");
    expect(isUserOverrideEligibleRole("Manager")).toBe(true);
    expect(userOverrideCatalog("POS")).toEqual([]);
    expect(userOverrideCatalog("Admin")).toEqual([]);
  });

  it("offers every non-POS catalog key to eligible roles", () => {
    const keys = userOverrideCatalog("Normal User").map((entry) => entry.key);
    expect(keys.length).toBe(PERMISSION_CATALOG.filter((entry) => entry.type !== "pos").length);
    expect(keys).toContain("tab_workers_payroll");
    expect(keys).toContain("page_analytics");
    expect(keys.some((key) => key.startsWith("pos_perm_"))).toBe(false);
  });
});

describe("override precedence", () => {
  it("grants a page to a Normal User whose role denies it by default", () => {
    expect(decide("Normal User", "page_analytics", [])).toBe(false);
    expect(decide("Normal User", "page_analytics", [], [{ featureKey: "page_analytics", enabled: true }])).toBe(true);
  });

  it("grants a tab the Manager role restricts, and denies one the role allows", () => {
    const rows = [{ featureKey: "tab_workers_payroll", enabled: false }];
    expect(decide("Manager", "tab_workers_payroll", rows)).toBe(false);
    expect(decide("Manager", "tab_workers_payroll", rows, [{ featureKey: "tab_workers_payroll", enabled: true }])).toBe(
      true
    );
    expect(decide("Owner", "tab_workers_bonuses", [])).toBe(true);
    expect(decide("Owner", "tab_workers_bonuses", [], [{ featureKey: "tab_workers_bonuses", enabled: false }])).toBe(
      false
    );
  });

  it("never changes POS, Admin or Developer decisions", () => {
    const rows = [{ featureKey: "page_analytics", enabled: false }];
    expect(decide("POS", "page_analytics", rows, [{ featureKey: "page_analytics", enabled: true }])).toBe(false);
    expect(decide("POS", "page_pos", [], [{ featureKey: "page_pos", enabled: false }])).toBe(true);
    expect(decide("Admin", "page_analytics", [], [{ featureKey: "page_analytics", enabled: false }])).toBe(true);
    expect(decide("Developer", "page_analytics", [], [{ featureKey: "page_analytics", enabled: false }])).toBe(true);
  });

  it("never grants Settings, user or company management or remote support", () => {
    for (const key of USER_OVERRIDE_NEVER_GRANTED_KEYS) {
      expect(decide("Normal User", key, [], [{ featureKey: key, enabled: true }])).toBe(false);
      const known = PERMISSION_CATALOG.some((entry) => entry.key === key);
      expect(userOverrideRefusal("Manager", key, true)).toBe(known ? "never_granted" : "unknown_key");
      if (known) expect(userOverrideRefusal("Manager", key, false)).toBeNull();
    }
    // A Deny still applies to a role that has the key by default.
    expect(decide("Owner", "page_settings", [], [{ featureKey: "page_settings", enabled: false }])).toBe(false);
  });

  it("keeps ERP Tester away from Settings and View Only / Create Only away from actions", () => {
    expect(decide("ERP Tester", "page_settings", [], [{ featureKey: "page_settings", enabled: true }])).toBe(false);
    expect(userOverrideRefusal("View Only", "act_create_voucher", true)).toBe("read_only_role_action");
    expect(userOverrideRefusal("Create Only", "act_approve_voucher", true)).toBe("read_only_role_action");
    expect(userOverrideRefusal("View Only", "act_create_voucher", false)).toBeNull();
    expect(userOverrideRefusal("View Only", "page_analytics", false)).toBeNull();
    expect(
      decide(
        "View Only",
        "act_adjust_stock",
        [{ featureKey: "act_adjust_stock", enabled: false }],
        [{ featureKey: "act_adjust_stock", enabled: true }]
      )
    ).toBe(false);
  });

  it("refuses unknown and POS capability keys", () => {
    expect(userOverrideRefusal("Manager", "not_a_key", true)).toBe("unknown_key");
    expect(userOverrideRefusal("Manager", "pos_perm_discount", true)).toBe("unknown_key");
    expect(userOverrideRefusalMessage("unknown_key")).toMatch(/not recognised/);
    expect(userOverrideRefusalMessage("never_granted")).toMatch(/Settings/);
    expect(userOverrideRefusalMessage("read_only_role_action")).toMatch(/View Only/);
    expect(userOverrideRefusalMessage("tester_settings")).toMatch(/ERP Tester/);
  });

  it("ignores stored overrides a later role change no longer permits", () => {
    const stored = [
      { featureKey: "act_adjust_stock", enabled: true },
      { featureKey: "page_analytics", enabled: true },
    ];
    expect(applicableUserOverrides("View Only", stored)).toEqual([{ featureKey: "page_analytics", enabled: true }]);
    expect(applicableUserOverrides("POS", stored)).toEqual([]);
  });

  it("does not change the role map passed in", () => {
    const roleMap = new Map([["page_analytics", false]]);
    applyUserFeatureOverrides(roleMap, "Manager", [{ featureKey: "page_analytics", enabled: true }]);
    expect(roleMap.get("page_analytics")).toBe(false);
  });
});

describe("rows returned to the browser", () => {
  it("replaces overridden role rows, adds override-only rows and marks the source", () => {
    const rows = mergeUserOverridesIntoRows(
      [
        { role: "Manager", featureKey: "tab_workers_payroll", enabled: false },
        { role: "Manager", featureKey: "page_daybook", enabled: true },
      ],
      "Manager",
      [
        { featureKey: "tab_workers_payroll", enabled: true },
        { featureKey: "page_analytics", enabled: false },
        { featureKey: "page_settings", enabled: true },
      ]
    );
    expect(rows).toEqual([
      { role: "Manager", featureKey: "tab_workers_payroll", enabled: true, source: "user_override" },
      { role: "Manager", featureKey: "page_daybook", enabled: true, source: "role" },
      { featureKey: "page_analytics", enabled: false, source: "user_override" },
    ]);
  });

  it("returns POS role rows unchanged", () => {
    const rows = mergeUserOverridesIntoRows([{ featureKey: "page_pos", enabled: true }], "POS", [
      { featureKey: "page_pos", enabled: false },
    ]);
    expect(rows).toEqual([{ featureKey: "page_pos", enabled: true, source: "role" }]);
  });
});

describe("ERP sidebar pages", () => {
  it("adds and removes ERP pages from page_<key> overrides", () => {
    expect(
      applyUserOverridesToErpPageKeys(
        "Manager",
        ["daybook", "accounts"],
        [
          { featureKey: "page_analytics", enabled: true },
          { featureKey: "page_daybook", enabled: false },
          { featureKey: "tab_workers_payroll", enabled: true },
          { featureKey: "page_settings", enabled: true },
        ],
        FEATURE_KEYS
      ).sort()
    ).toEqual(["accounts", "analytics"]);
  });

  it("ignores keys that are not ERP pages and leaves POS unchanged", () => {
    expect(
      applyUserOverridesToErpPageKeys("Manager", [], [{ featureKey: "page_unknown", enabled: true }], FEATURE_KEYS)
    ).toEqual([]);
    expect(
      applyUserOverridesToErpPageKeys("POS", ["pos"], [{ featureKey: "page_pos", enabled: false }], FEATURE_KEYS)
    ).toEqual(["pos"]);
  });
});

describe("request parsing", () => {
  it("accepts a unique list of known keys with boolean decisions", () => {
    expect(
      parseUserFeatureOverrides([
        { featureKey: "page_analytics", enabled: true },
        { featureKey: "tab_workers_payroll", enabled: false },
      ])
    ).toEqual([
      { featureKey: "page_analytics", enabled: true },
      { featureKey: "tab_workers_payroll", enabled: false },
    ]);
    expect(parseUserFeatureOverrides([])).toEqual([]);
  });

  it.each([
    ["not an array", { featureKey: "page_analytics", enabled: true }],
    ["unknown key", [{ featureKey: "nope", enabled: true }]],
    ["POS key", [{ featureKey: "pos_perm_refund", enabled: true }]],
    [
      "duplicate",
      [
        { featureKey: "page_analytics", enabled: true },
        { featureKey: "page_analytics", enabled: false },
      ],
    ],
    ["non-boolean", [{ featureKey: "page_analytics", enabled: "yes" }]],
    ["null entry", [null]],
    ["too many", Array.from({ length: USER_OVERRIDE_MAX_ENTRIES + 1 }, () => ({ featureKey: "x", enabled: true }))],
  ])("rejects %s", (_label, value) => {
    expect(parseUserFeatureOverrides(value)).toBeNull();
  });
});
