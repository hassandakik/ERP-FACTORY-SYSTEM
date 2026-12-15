/**
 * Audit 3.9 access matrix for role checks that compare a lower-cased role:
 * the monitoring endpoints (/api/health/performance, /api/health/incidents),
 * factory daybook voucher voiding and the priority-scan queue position. Pins
 * the decisions before and after the move to named V2 role permissions.
 */
import type { Request, Response } from "express";
import { describe, expect, it } from "vitest";

import { isMonitoringRole } from "../server/middleware/requestLoggerHelpers";
import { handlePerformanceDashboard } from "../server/lib/performanceDashboard";
import { handleOperationalIncidents } from "../server/lib/operationalAlertRuntime";
import { isVoucherVoidingRole } from "../server/routes/factory/docs-users/daybookVoucherVoid";
import { canManagePriorityPosition } from "../server/routes/factory/customer-orders/priority-scan-config/disableStalePriorityScanConfigs";
import { getUserHideAllCosts } from "../server/routes/factory/helpers/_helpersHelpers";
import { COMPANY_ROLE_NAMES } from "../shared/accessControlV2RolePermissions";

const ROLES = [...COMPANY_ROLE_NAMES, "admin", "DEVELOPER", "owner", "", "Unknown"];
const lower = (role: string) => role.toLowerCase();

function req(role: string, path = "/api/health/incidents.json") {
  return { method: "GET", path, session: { currentRole: role }, user: { role } } as Request;
}

/** The part of Express's response the monitoring handlers write to. */
interface RecordingResponse {
  status(code: number): RecordingResponse;
  json(body: unknown): RecordingResponse;
  send(body: unknown): RecordingResponse;
  type(type: string): RecordingResponse;
  setHeader(name: string, value: number | string | readonly string[]): RecordingResponse;
  set(field: string, value?: string | string[]): RecordingResponse;
}

function statusOf(handler: (req: Request, res: Response) => boolean, request: Request): number {
  let status = 200;
  const res: RecordingResponse = {
    status(code: number) {
      status = code;
      return res;
    },
    json: () => res,
    send: () => res,
    type: () => res,
    setHeader: () => res,
    set: () => res,
  };
  handler(request, res as Response);
  return status;
}

describe("monitoring endpoints per role (Admin and Developer, any letter case)", () => {
  it.each(ROLES)("%s", (role) => {
    const allowed = ["admin", "developer"].includes(lower(role));
    expect(isMonitoringRole(req(role))).toBe(allowed);
    expect(statusOf(handlePerformanceDashboard, req(role, "/api/health/performance.json")) === 403).toBe(!allowed);
    expect(statusOf(handleOperationalIncidents, req(role)) === 403).toBe(!allowed);
  });
});

describe("factory voucher voiding, priority position and cost visibility per role", () => {
  it.each(ROLES)("%s", async (role) => {
    const privileged = ["admin", "owner", "developer"].includes(lower(role));
    expect(isVoucherVoidingRole(lower(role))).toBe(privileged);
    expect(canManagePriorityPosition(req(role))).toBe(privileged);
    if (privileged) {
      // Privileged roles always see costs without reading the profile.
      expect(await getUserHideAllCosts({ session: { userId: "x", currentRole: role } } as Request)).toBe(
        false
      );
    }
  });
});
