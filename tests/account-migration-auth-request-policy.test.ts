import { describe, expect, it } from "vitest";
import {
  canReadAccountMigrationSource,
  isAccountMigrationSourceReadPath,
} from "../server/services/security/accountMigrationRequestPolicy";

// The cross-company read through the central boundary (role, then membership of the
// named company) is exercised in tests/access-boundary-company-scope.test.ts and over
// HTTP in tests/account-migration-routes.test.ts; the allowance is declared once in
// config/route-access-manifest.json, which verify:route-access-coverage checks.
describe("account migration Admin source-read authorization", () => {
  it("allows the exact source read only for Admin and Developer", () => {
    expect(canReadAccountMigrationSource("GET", "/api/admin/account-migration/accounts/13", "Admin")).toBe(true);
    expect(canReadAccountMigrationSource("get", "/api/admin/account-migration/accounts/13", "Developer")).toBe(true);
    for (const role of ["Owner", "Manager", "POS", "ERP Tester", "", null]) {
      expect(canReadAccountMigrationSource("GET", "/api/admin/account-migration/accounts/13", role)).toBe(false);
    }
  });

  it("does not broaden other routes or mutating requests", () => {
    expect(isAccountMigrationSourceReadPath("POST", "/api/admin/account-migration/accounts/13")).toBe(false);
    expect(isAccountMigrationSourceReadPath("GET", "/api/admin/account-migration/accounts/0")).toBe(false);
    expect(isAccountMigrationSourceReadPath("GET", "/api/admin/account-migration/accounts/13/extra")).toBe(false);
    expect(isAccountMigrationSourceReadPath("GET", "/api/admin/account-migration/companies")).toBe(false);
    expect(isAccountMigrationSourceReadPath("GET", "/api/ledger-accounts/13")).toBe(false);
    expect(isAccountMigrationSourceReadPath("GET", "/api/admin/account-migration/undo")).toBe(false);
  });
});
