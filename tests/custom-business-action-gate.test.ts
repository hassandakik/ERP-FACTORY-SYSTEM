import { expect, it, vi, beforeEach } from "vitest";
import type { Request, Response } from "express";
import { makeRequest, makeResponse } from "./helpers/readMicrocacheFakes";
import { db, type DbTransaction } from "../server/db";
import type { ActiveCompanyPermissionContext } from "../server/services/security/activeCompanyPermissionContext";
import type { CustomBusinessGrant } from "@shared/customBusinessActions";

import {
  assertCustomRecordDeletion,
  enforceCustomBusinessAction,
  CustomDeleteWindowRefusal,
} from "../server/services/security/customBusinessActionGate";

const mocks = {
  assignedType: vi.fn(),
  companyBusinessDate: vi.fn().mockResolvedValue("2026-12-21"),
};
const enforce = (req: Request, res: Response, company: ActiveCompanyPermissionContext) =>
  enforceCustomBusinessAction(req, res, company, mocks);
const assertDelete = (tx: DbTransaction, input: Parameters<typeof assertCustomRecordDeletion>[1]) =>
  assertCustomRecordDeletion(tx, input, mocks);

const context: ActiveCompanyPermissionContext = {
  userId: "test-user",
  companyId: 42,
  role: "Normal User",
  developerBypass: false,
  assignedLocationId: null,
  cashAccountId: null,
  posStation: null,
  canSellNegativeStock: false,
  posViewOnly: false,
  daybookEditDays: 0,
  canAccessCustomers: false,
  canDeleteRecords: false,
};

function requestFor(method: string, path: string, ruleIds: string[]) {
  const request = makeRequest({ method, path });
  request.routeAccess = {
    ruleIds,
    methodFallback: false,
    companyScope: "active-company",
    crossCompany: new Set(),
    companyRoles: [],
    sessionRoleAllow: null,
    permissions: [],
    policies: [],
    pathCompanyIds: [],
  };
  return request;
}
function response() {
  const res = makeResponse();
  vi.spyOn(res, "status");
  return res;
}
function assignment(grants?: CustomBusinessGrant[]) {
  mocks.assignedType.mockResolvedValue({ entry: { businessActions: grants } });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.assignedType.mockResolvedValue(null);
});

it("keeps existing unassigned employees and older types unchanged", async () => {
  const req = requestFor("DELETE", "/api/anything/1", ["DELETE /api/anything/:id#1"]);
  expect(await enforce(req, response(), context)).toBe(true);
  assignment();
  expect(await enforce(req, response(), context)).toBe(true);
  expect(await enforce(req, response(), { ...context, role: "Admin" })).toBe(true);
});

it("allows only granted verified signatures for this membership's company", async () => {
  assignment([{ resource: "factory.mix_batches", action: "delete", days: 7 }]);
  const req = requestFor("DELETE", "/api/factory/mix-batches/1", ["DELETE /api/factory/mix-batches/:id#1"]);
  expect(await enforce(req, response(), context)).toBe(true);
  expect(req.customVerifiedDelete).toBe(true);
  expect(mocks.assignedType).toHaveBeenCalledWith(db, 42, "test-user");
  const res = response();
  const alternate = requestFor("POST", "/api/vouchers/bulk-delete", ["POST /api/vouchers/bulk-delete#1"]);
  expect(await enforce(alternate, res, context)).toBe(false);
  expect(res.status).toHaveBeenCalledWith(403);
  assignment([]);
  expect(await enforce(req, res, context)).toBe(false);
});

it("retains exact login and presence transport exemptions and demands a create guard", async () => {
  assignment([{ resource: "erp.suppliers", action: "create" }]);
  const req = requestFor("POST", "/api/suppliers", ["POST /api/suppliers#1"]);
  expect(await enforce(req, response(), context)).toBe(true);
  expect(req.customVerifiedCreate).toBe(true);
  expect(await enforce(requestFor("POST", "/api/auth/set-company", []), response(), context)).toBe(true);
});

it("uses the locked record date and server company date; denies revoked and out-of-window grants", async () => {
  const tx = {} as DbTransaction;
  const record = {
    companyId: 42,
    userId: "test-user",
    resource: "factory.mix_batches" as const,
    recordDate: "2026-12-15",
  };
  assignment([{ resource: "factory.mix_batches", action: "delete", days: 7 }]);
  await expect(assertDelete(tx, record)).resolves.toBeUndefined();
  expect(mocks.assignedType).toHaveBeenCalledWith(tx, 42, "test-user", true);
  expect(mocks.companyBusinessDate).toHaveBeenCalledWith(42, tx);
  await expect(assertDelete(tx, { ...record, recordDate: "2026-12-14" })).rejects.toBeInstanceOf(
    CustomDeleteWindowRefusal
  );
  await expect(assertDelete(tx, { ...record, recordDate: null })).rejects.toBeInstanceOf(CustomDeleteWindowRefusal);
  assignment([]);
  await expect(assertDelete(tx, record)).rejects.toBeInstanceOf(CustomDeleteWindowRefusal);
  mocks.assignedType.mockResolvedValue(null);
  await expect(assertDelete(tx, record)).rejects.toBeInstanceOf(CustomDeleteWindowRefusal);
  assignment();
  await expect(assertDelete(tx, record)).rejects.toBeInstanceOf(CustomDeleteWindowRefusal);
  assignment([{ resource: "factory.mix_batches", action: "delete", days: null }]);
  await expect(assertDelete(tx, { ...record, recordDate: "2000-01-01" })).resolves.toBeUndefined();
});

it("rechecks exact selection and changed days inside a locked deletion transaction", async () => {
  const tx = {} as DbTransaction;
  const record = {
    companyId: 42,
    userId: "test-user",
    resource: "factory.mix_batches" as const,
    recordDate: "2026-12-15",
  };
  const rule = "DELETE /api/factory/mix-batches/:id";
  const businessActions = [{ resource: record.resource, action: "delete", days: 7 }];
  mocks.assignedType.mockResolvedValue({ entry: { businessActions, pageActionSignatures: [rule] } });
  await expect(assertDelete(tx, record)).resolves.toBeUndefined();
  mocks.assignedType.mockResolvedValue({ entry: { businessActions, pageActionSignatures: [] } });
  await expect(assertDelete(tx, record)).rejects.toBeInstanceOf(CustomDeleteWindowRefusal);
  mocks.assignedType.mockResolvedValue({
    entry: { businessActions: [{ ...businessActions[0], days: 1 }], pageActionSignatures: [rule] },
  });
  await expect(assertDelete(tx, record)).rejects.toBeInstanceOf(CustomDeleteWindowRefusal);
});
