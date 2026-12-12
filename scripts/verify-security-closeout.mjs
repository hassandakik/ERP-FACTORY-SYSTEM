#!/usr/bin/env node
import fs from "node:fs";
import process from "node:process";

const failures = [];

function read(file) {
  if (!fs.existsSync(file)) {
    failures.push("Missing required file: " + file);
    return "";
  }
  return fs.readFileSync(file, "utf8");
}

function requireMarkers(file, markers) {
  const source = read(file);
  for (const marker of markers) {
    if (!source.includes(marker)) {
      failures.push(file + ": missing required marker: " + marker);
    }
  }
  return source;
}

// Privileged maintenance is no longer mounted on its own. The access boundary
// is mounted once and runs the check for every route whose rule in
// config/route-access-manifest.json lists the "privileged-maintenance" policy.
const registrar = requireMarkers("server/routes/tenantBoundaryRegistrar.ts", [
  "createManifestAccessBoundary",
  "app.use(createManifestAccessBoundary())",
]);

requireMarkers("server/security/access/accessPolicies.ts", [
  '"privileged-maintenance": fromGuard(enforcePrivilegedMaintenanceScope)',
]);

const accessManifest = requireMarkers("config/route-access-manifest.json", ['"privileged-maintenance"']);
if ((accessManifest.match(/"privileged-maintenance"/g) ?? []).length < 50) {
  failures.push("config/route-access-manifest.json: privileged-maintenance is declared on unexpectedly few routes");
}

const policy = requireMarkers("server/services/security/privilegedMaintenanceRoutePolicy.ts", [
  '"administration.repair"',
  '"POST", "PUT", "PATCH", "DELETE"',
  "PRIVILEGED_MAINTENANCE_ROLE_REQUIRED",
  "PRIVILEGED_MAINTENANCE_PERMISSION_REQUIRED",
  'hasRolePermission(input.role, "system.developer") && input.developerBypass',
  '!hasRolePermission(input.role, "company.admin")',
  '!input.permissions.includes(PRIVILEGED_MAINTENANCE_PERMISSION)',
]);

// The centralized permission map preserves the exact old role comparisons.
requireMarkers("shared/accessControlV2RolePermissions.ts", [
  '"system.developer": ["Developer"]',
  '"company.admin": ["Admin"]',
]);

requireMarkers("server/middleware/privilegedMaintenanceScope.ts", [
  "getActiveCompanyPermissionContext",
  "getCompanyRequestRuntimeContext",
  "loadNamedPermissions",
  "SecuritySchemaUnavailableError",
  "privilegedMutationRateLimit",
  "privileged_maintenance_denied",
]);

// Tenant isolation lives in the schema migrations (migrations/0001_baseline_schema.sql),
// and migrations/manifest/schema.tsv records the resulting catalog that CI proves
// a fresh database reaches and that startup verifies.
requireMarkers("migrations/0001_baseline_schema.sql", [
  "ENABLE ROW LEVEL SECURITY",
  "FORCE ROW LEVEL SECURITY",
  "erp_current_company_id()",
  "erp_authorized_company_ids()",
  "erp_company_scope_matches",
  "voucher_entries_company_scope_policy",
  "voucher_entries_company_idx",
  "voucher_entries_sync_company_id",
  "vouchers_sync_entry_company_id",
  "erp_company_scope_matches(company_id)",
]);

const manifestEntries = new Map();
for (const line of (read("migrations/manifest/schema.tsv") ?? "").split("\n")) {
  const [kind, identity, definition] = line.split("\t");
  if (kind && definition) manifestEntries.set(`${kind}\t${identity}`, JSON.parse(definition));
}

for (const table of [
  "vouchers",
  "customers",
  "ledger_accounts",
  "bank_accounts",
  "fixed_assets",
  "stock_groups",
  "stock_items",
  "inventory",
  "voucher_entries",
]) {
  const definition = manifestEntries.get(`table\tpublic.${table}`);
  if (!definition?.rls || !definition?.forceRls) {
    failures.push("Schema no longer enables and forces row-level security on tenant table: " + table);
  }
  const policy = manifestEntries.get(`policy\tpublic.${table}.${table}_company_scope_policy`);
  if (!policy || !String(policy.using ?? "").includes("erp_company_scope_matches(company_id)")) {
    failures.push("Schema no longer scopes tenant table by company: " + table);
  }
}

// The live-backup workflow was removed on 2026-12-01 (it had been disabled in
// GitHub); the disposable backup/restore rehearsal in nightly-training-audit.yml remains.
const backup = requireMarkers(".github/workflows/nightly-training-audit.yml", ["pg_dump", "pg_restore"]);
if (/pg_dump[^\n]*--enable-row-security/.test(backup)) {
  failures.push("Backup rehearsal must not use pg_dump --enable-row-security.");
}
if (/ALTER TABLE[^\n]*NO FORCE ROW LEVEL SECURITY/i.test(backup)) {
  failures.push("Backup rehearsal must never disable FORCE ROW LEVEL SECURITY.");
}

const securityWorkflow = requireMarkers(".github/workflows/security.yml", [
  "Block unreviewed high and critical production vulnerabilities",
  "npm run verify:dependency-audit",
  "Checkout full history",
  "--results=verified",
  "Focused security readiness",
  "npm run check:security",
]);

const dependencyAudit = requireMarkers("scripts/verify-dependency-audit.mjs", [
  'new Set(["high", "critical"])',
  "reviewOn",
  "fixAvailable",
  "npm audit",
]);

const permissionsDoc = read("docs/security/permissions-security.md");
const architectureDoc = read("docs/ARCHITECTURE.md");
for (const [file, source] of [
  ["docs/security/permissions-security.md", permissionsDoc],
  ["docs/ARCHITECTURE.md", architectureDoc],
]) {
  if (/no (?:db-level )?row-level security/i.test(source) || /only by application-level filtering/i.test(source)) {
    failures.push(file + ": stale pre-RLS tenant-isolation wording remains.");
  }
}

requireMarkers("docs/archive/security/security-company-isolation-wave3.md", [
  "FORCES ROW LEVEL SECURITY",
  "administration.repair",
  "BYPASSRLS",
  "TruffleHog",
  "npm run check:security",
]);

requireMarkers(".github/maintenance-bots.md", [
  "fails loudly",
  "BYPASSRLS",
]);

const packageJson = JSON.parse(read("package.json") || "{}");
if (
  packageJson.scripts?.["verify:security-wave3"] !==
  "node scripts/verify-security-closeout.mjs"
) {
  failures.push("package.json is missing the exact verify:security-wave3 script.");
}

const focusedRunner = requireMarkers("scripts/run-program-6-focused-security-checks.mjs", [
  "scripts/verify-security-closeout.mjs",
  "tests/phase33e-tenant-isolation-boundary.test.ts",
  "tests/global-maintenance-route-policy.test.ts",
  "tests/operational-permission-route-policy.test.ts",
  "tests/privileged-maintenance-route-policy.test.ts",
]);

requireMarkers("config/doc-index.json", [
  '"docs/archive/security/security-company-isolation-wave3.md": "record"',
]);

if (!registrar || !policy || !securityWorkflow || !dependencyAudit || !focusedRunner) {
  failures.push("Wave 3 closeout source set is incomplete.");
}

if (failures.length) {
  console.error("Security + Company Isolation Wave 3 closeout verification failed:");
  for (const failure of failures) console.error("- " + failure);
  process.exit(1);
}

console.log(
  "Security + Company Isolation Wave 3 closeout verified: tenant RLS, privileged maintenance, backup/BYPASSRLS, dependency and secret gates are pinned."
);
