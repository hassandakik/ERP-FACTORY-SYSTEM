import path from "node:path";
import { describe, expect, it } from "vitest";
import { readModuleFamily } from "../scripts/lib/readModuleFamily.mjs";
import { COMPANY_SCOPE_POLICY } from "../server/schema/companyScopePolicy.mjs";

import {
  functionDefinition,
  hasPolicy,
  hasTable,
  manifestEntry,
  tableRowLevelSecurity,
  triggerDefinition,
} from "./helpers/schemaManifest";

const root = process.cwd();
// A split module is read together with the siblings extracted from it.
const read = (name: string) => readModuleFamily(path.join(root, name));

// The routes, their administrator gate, revisioned audited saves and shadow mode are
// exercised over HTTP in tests/access-control-v2-effective-permissions-http.test.ts and
// tests/access-control-v2-store.test.ts; their guard chains are pinned by
// config/route-manifest.json.
describe("Phase 2 permission API security registration contract", () => {
  const migration = read("migrations/archive/legacy/20261024_001_permissions_control_center_shadow.sql");

  it("keeps schema additive, forced-company-RLS and audit append-only", () => {
    for (const table of [
      "access_role_templates",
      "access_role_rules",
      "access_user_overrides",
      "access_policy_versions",
      "access_policy_change_audit",
    ]) {
      expect(hasTable(table), table).toBe(true);
      expect(tableRowLevelSecurity(table), table).toEqual({ rls: true, forceRls: true });
      expect(hasPolicy(table, "access_company_scope"), table).toBe(true);
      expect(manifestEntry("policy", `public.${table}.access_company_scope`)?.def).toMatchObject({
        using: COMPANY_SCOPE_POLICY,
        check: COMPANY_SCOPE_POLICY,
      });
    }
    expect(triggerDefinition("access_user_overrides", "access_override_company_guard_trg")).toContain(
      "EXECUTE FUNCTION access_override_company_guard()"
    );
    expect(functionDefinition("access_override_company_guard")).toContain("ACCESS_OVERRIDE_COMPANY_ROLE_REQUIRED");
    expect(triggerDefinition("access_policy_change_audit", "access_policy_audit_append_only_trg")).toContain(
      "BEFORE DELETE OR UPDATE ON public.access_policy_change_audit"
    );
    expect(functionDefinition("access_policy_audit_append_only")).toContain("ACCESS_POLICY_AUDIT_APPEND_ONLY");
    // The historical (archived) migration that introduced these tables changed no business data.
    expect(migration).not.toMatch(
      /(?:UPDATE|DELETE)\s+(?:FROM\s+)?(?:vouchers|voucher_entries|inventory|role_feature_permissions)\b/i
    );
  });
});
