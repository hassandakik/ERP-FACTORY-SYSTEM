import { expect, it } from "vitest";
import { permits, canPostMirror } from "../server/services/hmdConnector/isolatedPolicy";
import catalog from "../server/services/hmdConnector/hmd-isolated-operation-policy.json";
type Access = Parameters<typeof permits>[0];
const employeeId = "employee";
function decision(id: string, companyType: string, changes: Partial<Access> = {}, approval = false) {
  const rule = catalog.operations.find((row) => row.id === id);
  if (!rule) throw Error("Missing operation " + id);
  const grant = { companyId: 1, employeeId, approve: true, operations: [id] };
  return permits(
    {
      employeeId,
      companyId: 1,
      companyType,
      grant,
      locationId: null,
      role: "Admin",
      can: () => true,
      viewOnly: false,
      hidden: [],
      ...changes,
    },
    rule,
    approval
  );
}
it.each([
  ["retail_sale", "retail", true],
  ["retail_sale", "erp", false],
  ["draft_create", "erp", true],
  ["pos_draft", "erp", true],
  ["pos_draft", "properties", false],
  ["rental_unit", "properties", true],
  ["rental_unit", "erp", false],
  ["employee", "erp", true],
  ["employee", "properties", false],
  ["company", "erp", true],
] as const)("checks the company for %s within %s", (op, company, allowed) => {
  expect(decision("phase10.remaining." + op, company)).toBe(allowed);
});
it("rejects location-bound non-retail requests and approval by a restricted operator", () => {
  const limited = { locationId: 1 };
  expect(decision("phase10.remaining.employee", "erp", limited)).toBe(false);
  expect(decision("phase9.factory.attendance_read", "factory", limited)).toBe(false);
  expect(decision("phase10.remaining.pos_draft", "retail", limited, true)).toBe(false);
  expect(decision("phase9.factory.attendance_read", "erp")).toBe(false);
  expect(decision("phase9.factory.attendance_read", "factory_v2")).toBe(true);
});
it("does not infer the right to export a cost report from company membership", () => {
  const id = "phase11.report.hmd_report_history";
  expect(decision(id, "erp")).toBe(true);
  expect(decision(id, "factory")).toBe(false);
  for (const patch of [
    { role: "Owner" },
    { locationId: 1 },
    { viewOnly: true },
    { hidden: ["cost"] },
    { can: (_resource: string, action: string) => action !== "view" },
  ])
    expect(decision(id, "erp", patch)).toBe(false);
});
it("requires the grant, role and live approval permission together", () => {
  const id = "phase6.purchase.post";
  const grant = { companyId: 1, employeeId, operations: [id] };
  expect(decision(id, "erp", {}, true)).toBe(true);
  expect(decision(id, "erp", { grant }, true)).toBe(false);
  expect(decision(id, "erp", { role: "User" }, true)).toBe(false);
  expect(decision(id, "erp", { can: (_, action) => action !== "approve" }, true)).toBe(false);
  expect(decision(id, "erp", { grant: { ...grant, operations: [] } })).toBe(false);
});

const custom = { id: "type", name: "Clerk", members: [1], grants: ["page_customers"] };
const normal = { role: "Normal User", customType: custom };
it("checks exact customer grants and limits masked access to safe projections", () => {
  const id = "phase5.hmd_erp_customers";
  const masked = { ...custom, strictDataReads: true as const, maskFinancialFields: true as const };
  expect(decision(id, "erp", { ...normal, customType: masked })).toBe(true);
  expect(decision(id, "erp", { ...normal, customType: { ...masked, customRoutePaths: [] } })).toBe(false);
  expect(decision(id, "erp", { ...normal, customType: { ...custom, grants: [] } })).toBe(false);
  expect(decision(id + "_export", "erp", normal)).toBe(false);
  expect(
    decision(id + "_export", "erp", { ...normal, customType: { ...masked, grants: ["page_customers", "exp_excel"] } })
  ).toBe(true);
  expect(
    decision("phase5.hmd_erp_vouchers", "erp", { ...normal, customType: { ...masked, grants: ["page_vouchers"] } })
  ).toBe(false);
  expect(
    decision("phase10.remaining.employee", "erp", { ...normal, customType: { ...custom, strictDataReads: true } })
  ).toBe(false);
});
it("distinguishes legacy access from explicit business restrictions", () => {
  const id = "phase10.remaining.draft_create";
  expect(decision(id, "erp", normal)).toBe(true);
  for (const restriction of [{ businessActions: [] }, { pageActionSignatures: [] }]) {
    const restricted = { ...normal, customType: { ...custom, ...restriction } };
    expect(decision(id, "erp", restricted)).toBe(false);
    expect(decision("phase10.remaining.draft_delete.preview", "erp", restricted)).toBe(false);
    expect(decision(id, "erp", restricted, true)).toBe(false);
  }
});

it("requires independent voucher rights for each mirrored posting participant", () => {
  const limited = (blocked: string) => ({
    can: (resource: string, action: string) => resource === "erp.vouchers" && action !== blocked,
  });
  expect(canPostMirror(limited("view"), false)).toBe(false);
  expect(canPostMirror(limited("create"), false)).toBe(false);
  expect(canPostMirror(limited("approve"), false)).toBe(true);
  expect(canPostMirror(limited("approve"), true)).toBe(false);
  expect(canPostMirror(limited("delete"), true)).toBe(true);
});

import { customOperationAllowed } from "../server/services/hmdConnector/customOperationAccess";
import pages from "../server/services/hmdConnector/hmd-isolated-erp-reads.json";
import { STOCK_TEMPLATE_EXPORT } from "../shared/customPageActions";

it.each(pages.bindings)("enforces exact export restrictions for $name", (page) => {
  const rule = catalog.operations.find((op) => op.id === "phase5." + page.name);
  if (!rule) throw Error(page.name);
  const entry = { ...custom, grants: page.features };
  expect(customOperationAllowed(entry, rule)).toBe(true);
  for (const pageActionSignatures of [[], [STOCK_TEMPLATE_EXPORT]]) {
    expect(customOperationAllowed({ ...entry, businessActions: [], pageActionSignatures }, rule)).toBe(
      page.action === "view"
    );
  }
});

it.each([1, null])("does not apply voucher delete grants to unverified draft age (%s)", (days) => {
  const customType: Access["customType"] = {
    ...custom,
    businessActions: [{ resource: "erp.vouchers", action: "delete", days }],
  };
  for (const suffix of ["preview", "post"])
    expect(decision("phase10.remaining.draft_delete." + suffix, "erp", { ...normal, customType })).toBe(false);
});

import { selectedRules } from "../server/services/hmdConnector/isolatedRegistry";
import { deniedPageActions } from "./helpers/deniedPageActions";

it.each(deniedPageActions)("rejects direct grant of page action %s", (id) => {
  expect(() => selectedRules([{ companyId: 1, employeeId, approve: true, operations: [id] }])).toThrow(
    "Unreviewed operation"
  );
});
