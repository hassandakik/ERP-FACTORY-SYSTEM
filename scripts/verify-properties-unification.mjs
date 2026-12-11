#!/usr/bin/env node
/**
 * Phase 11: dependency-free static safety gate.
 * Run in a real checkout: node scripts/verify-properties-unification.mjs
 * This does NOT replace TypeScript, Vitest, browser, authorization or ledger tests.
 */
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readModuleFamily } from "./lib/readModuleFamily.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
// A split module is read together with the siblings extracted from it.
const read = (path) => readModuleFamily(new URL(path, "file://" + root));
const files = {
  centralDelete: "server/routes/rental/centralRentalPaymentDeletionRoute.ts",
  accrual: "server/routes/rental/rentalPaymentsAccrualRoutes.ts",
  routeFactory: "server/routes/shared/rentalRouteFactory.ts",
  permissions: "server/routes/rental/rentalRoutePermissions.ts",
  paymentPage: "client/src/pages/properties/RentalPaymentsLog.tsx",
  rentalsPage: "client/src/pages/properties/PropertyRentalPage.tsx",
  receiptMath: "client/src/pages/properties/property-rental/paymentsReceiptMath.ts",
  snapshot: "client/src/pages/properties/property-rental/historicalRentSnapshot.ts",
  reporting: "client/src/pages/properties/config/rentalReportingPresentation.ts",
  paymentUi: "client/src/pages/properties/config/rentalPaymentPresentation.ts",
  identity: "client/src/pages/properties/config/historicalRentReportingPolicy.ts",
  navigation: "client/src/properties/config/propertiesNavigation.ts",
  routes: "client/src/app/PropertiesRoutes.tsx",
  sidebar: "client/src/components/PropertiesSidebar.tsx",
  filters: "client/src/hooks/rental/useRentalPaymentsFilters.ts",
  sidebarPrimitives: "client/src/components/sidebar/sidebarPrimitives.tsx",
  premium: "client/src/pages/properties/property-rental/components/PropertiesPaymentsPremium.tsx",
};
const content = Object.fromEntries(Object.entries(files).map(([name, path]) => [name, read(path)]));
// True when a route mounts these guards back to back, however the formatter wraps the call.
const mountsGuards = (source, ...guards) => source.replace(/\s+/g, " ").includes(guards.join(", ") + ",");
const checks = [
  ["posted payment deletion uses canonical authorization", () => mountsGuards(content.centralDelete, "requireAuth", "requireRentalDeletePermission")],
  ["scheduled cancellation uses canonical authorization", () => mountsGuards(content.accrual, "requireAuth", "requireRentalDeletePermission")],
  ["reconciliation uses canonical authorization", () => mountsGuards(content.routeFactory, "requireAuth", "requireRentalReconciliationPermission")],
  ["permission policy reads active company from database", () => content.permissions.includes("getActiveCompanyPermissionContext")],
  ["no legacy reconciliation role fallback", () => !content.routeFactory.includes("session?.role")],
  ["reconciliation restricted to Admin/Developer", () => content.permissions.includes('!hasRolePermission(context.role, "system.admin")') /* Admin and Developer */],
  ["posted deletion retains company/module scope", () => content.centralDelete.includes("companyId") && content.centralDelete.includes("module")],
  ["scheduled cancellation retains company/module/status predicates", () => ["eq(propertyPayments.companyId, companyId)", "eq(propertyPayments.module, module)", "postingStatus"].every((value) => content.accrual.includes(value))],
  ["posted voucher and cash account required for cash receipt", () => content.receiptMath.includes('row.postingStatus === "POSTED" && row.voucherId != null && row.cashAccountId != null')],
  ["TSV exports fail closed for non-USD currencies", () => content.receiptMath.includes("assertUsdHistoryExport(rows)")],
  ["historical cutoff remains 2026-10-26", () => content.snapshot.includes('HISTORICAL_RENT_CUTOFF = "2026-10-26"')],
  ["historical company identity remains stable", () => ["company.id === HASSAN_PROPERTIES_REPORTING_COMPANY_ID", "company.code === HASSAN_PROPERTIES_REPORTING_COMPANY_CODE"].every((value) => content.identity.includes(value))],
  ["unreachable reconciliation tabs removed", () => !content.paymentPage.includes("RECONCILIATION_VIEWS") && !content.filters.includes("effectiveView")],
  // The filters pass only the period, so the bounds fall back to the company business day.
  ["company business day used in payment filters", () => /rentalPeriodBounds\([^,()]+\)/.test(content.filters) && content.reporting.includes("rentalPeriodBounds(period: PaymentsPeriod, businessToday: string = getAppDate())")],
  ["currency checks present in both financial UIs", () => content.paymentPage.includes("hasSingleUsdBasis(filtered)") && content.rentalsPage.includes("contractTotalsAreUsd")],
  ["full-history button restricted to verified historical view", () => content.paymentPage.includes("const copyIsFull = isFullHistory;")],
  ["never show false full-history button on other Properties companies", () => !content.paymentPage.includes("const copyIsFull = noFilters;")],
  ["single payment deletion confirmation used", () => content.paymentPage.includes("<RentalPaymentDeleteDialog") && !content.paymentPage.includes("<ConfirmDialog")],
  ["Properties deletion message does not assume auto transfer", () => content.paymentUi.includes("do not automatically transfer")],
  ["cross-module Properties payment deletion UI blocked", () => content.premium.includes("mayOfferRentalPaymentDelete")],
  ["payment day display is timezone neutral", () => content.paymentUi.includes('timeZone: "UTC"')],
  ["seven pinned Properties pages", () => (content.navigation.match(/navigation: "pinned"/g) ?? []).length === 7],
  ["dashboard route renders the Properties dashboard", () => content.routes.includes('<Route path="/properties/dashboard" component={PropertiesDashboard} />')],
  ["dashboard pinned in navigation", () => content.navigation.includes('path: "/properties/dashboard", label: "Dashboard", parent: null, capability: "workspace", navigation: "pinned"')],
  ["legacy rental redirects registered from manifest", () => content.routes.includes("Object.entries(PROPERTIES_LEGACY_RENTAL_REDIRECTS).map")],
  ["unknown routes safely redirect with replace", () => content.routes.includes('<Redirect replace to="/properties/daybook" />')],
  // The saved pinned order holds routes; each pinned link is looked up by its route with its own icon.
  ["sidebar pinned icons keyed by pathname", () => content.sidebar.includes("usePinnedOrder(") && content.sidebarPrimitives.includes("defaults.find((i) => i.url === url)")],
];
for (const [label, fn] of checks) {
  assert.ok(fn(), "FAIL: " + label);
  process.stdout.write("PASS " + label + "\n");
}
process.stdout.write(`Passed ${checks.length} static Properties regression checks.\n`);
