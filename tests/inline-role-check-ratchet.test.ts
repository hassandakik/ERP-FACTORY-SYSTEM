import { describe, expect, it } from "vitest";

import {
  compareInlineRoleChecks,
  countInlineRoleChecks,
  measureInlineRoleChecks,
  summarizeInlineRoleChecks,
} from "../scripts/audit-inline-role-checks.mjs";
import { readRatchet } from "../scripts/lib/ratchets.mjs";
import {
  COMPANY_ROLE_NAMES,
  ROLE_PERMISSIONS,
  hasRolePermission,
  hasRolePermissionIgnoringCase,
  type RolePermission,
} from "../shared/accessControlV2RolePermissions";

describe("inline role check ratchet (audit 3.9)", () => {
  it("counts role-name comparisons in either order, lower-cased or not, and ignores comments", () => {
    const source = [
      'if (req.session.role === "Admin" || role === "Developer") next();',
      'const pos = "POS" === user?.role;',
      'if (role.toLowerCase() !== "owner") deny();',
      '// role === "Admin" in a comment',
      'const kind = type === "Admin";',
      'requireRole(["Admin", "Developer"]);',
      'hasRolePermission(role, "system.admin");',
    ].join("\n");
    expect(countInlineRoleChecks(source)).toBe(4);
  });

  it("fails a file that gains a comparison or a new file with any", () => {
    expect(compareInlineRoleChecks({ "a.ts": 2, "b.ts": 1 }, { "a.ts": 2 })).toEqual([
      { file: "b.ts", count: 1, allowed: 0 },
    ]);
    expect(compareInlineRoleChecks({ "a.ts": 1 }, { "a.ts": 2 })).toEqual([]);
    expect(summarizeInlineRoleChecks({ "server/a.ts": 2, "client/src/b.tsx": 3 })).toEqual({ server: 2, client: 3 });
  });

  it("holds server and client to their reviewed baseline", () => {
    const baseline = readRatchet("inline-role-check-ratchet") as { files: Record<string, number> };
    expect(compareInlineRoleChecks(measureInlineRoleChecks(), baseline.files)).toEqual([]);
  });
});

describe("named role permissions: the full role matrix", () => {
  const expected: Record<RolePermission, string[]> = {
    "system.developer": ["Developer"],
    "system.admin": ["Admin", "Developer"],
    "company.privileged": ["Admin", "Owner", "Developer"],
    "company.owner_or_developer": ["Owner", "Developer"],
    "company.dated_edit_window": ["Owner", "Manager", "ERP Tester"],
    "company.admin": ["Admin"],
    "company.owner": ["Owner"],
    "company.manager": ["Manager"],
    "company.normal_user": ["Normal User"],
    "pos.terminal": ["POS"],
    "restricted.view_only": ["View Only"],
    "restricted.create_only": ["Create Only"],
    "restricted.erp_tester": ["ERP Tester"],
  };

  it("defines exactly the reviewed permissions", () => {
    expect(Object.keys(ROLE_PERMISSIONS).sort()).toEqual(Object.keys(expected).sort());
  });

  for (const [permission, allowed] of Object.entries(expected) as Array<[RolePermission, string[]]>) {
    it(`${permission}: allows ${allowed.join(", ")} and denies every other role`, () => {
      for (const role of COMPANY_ROLE_NAMES) {
        expect(hasRolePermission(role, permission)).toBe(allowed.includes(role));
      }
      for (const odd of [undefined, null, "", "admin", "ADMIN", " Admin", 1, {}]) {
        expect(hasRolePermission(odd, permission)).toBe(false);
      }
    });
  }

  it("matches lower-cased roles only through the ignore-case variant", () => {
    expect(hasRolePermissionIgnoringCase("admin", "system.admin")).toBe(true);
    expect(hasRolePermissionIgnoringCase("developer", "system.admin")).toBe(true);
    expect(hasRolePermissionIgnoringCase("owner", "system.admin")).toBe(false);
    expect(hasRolePermissionIgnoringCase("owner", "company.privileged")).toBe(true);
    expect(hasRolePermissionIgnoringCase(undefined, "company.privileged")).toBe(false);
    expect(hasRolePermission("admin", "system.admin")).toBe(false);
  });
});
