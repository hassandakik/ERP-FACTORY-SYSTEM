import { describe, expect, it } from "vitest";
import { COMPANY_ROLE_NAMES } from "@shared/accessControlV2RolePermissions";
import {
  ADMIN_OR_OWNER_ROLES,
  isRoleIn,
  MANAGEMENT_ROLES,
  NO_BACK_OFFICE_WRITE_ROLES,
  READ_ONLY_ROLES,
} from "@shared/roleGroups";

const members = (roles: ReadonlySet<string>) => COMPANY_ROLE_NAMES.filter((role) => isRoleIn(roles, role));

describe("role groups", () => {
  it("hold exactly the roles the replaced lists named", () => {
    expect(members(MANAGEMENT_ROLES)).toEqual(["Admin", "Developer", "Owner", "Manager"]);
    expect(members(ADMIN_OR_OWNER_ROLES)).toEqual(["Admin", "Owner"]);
    expect(members(READ_ONLY_ROLES)).toEqual(["View Only", "Create Only", "ERP Tester"]);
    expect(members(NO_BACK_OFFICE_WRITE_ROLES)).toEqual(["POS", "View Only", "Create Only", "ERP Tester"]);
  });

  it("never let in a missing or differently written role", () => {
    for (const role of [undefined, null, "", "admin", " Admin", 1])
      expect(isRoleIn(MANAGEMENT_ROLES, role)).toBe(false);
  });
});
