/**
 * Audit 3.9 access matrix for server/authHelpers.ts: record deletion and
 * dated-record edits, for every company role. Pins the decisions the inline
 * role comparisons made; the module must give the same answers on named V2
 * role permissions.
 */
import type { NextFunction, Request, Response } from "express";
import { describe, expect, it } from "vitest";

import { checkPOSLocation, requireRole } from "../server/auth";
import { canDelete, canModifyDate } from "../server/authHelpers";
import { COMPANY_ROLE_NAMES } from "../shared/accessControlV2RolePermissions";

const ROLES = [...COMPANY_ROLE_NAMES, "Unknown"];

function isoDay(offsetDays: number): string {
  return new Date(Date.now() - offsetDays * 86_400_000).toISOString().slice(0, 10);
}

function request(role: string, extra: Record<string, unknown> = {}) {
  return {
    user: { role },
    session: { userId: "u1", username: "u1", currentCompanyId: 1, ...((extra.session as object) ?? {}) },
    method: (extra.method as string) ?? "DELETE",
    path: (extra.path as string) ?? "/api/customers/5",
    body: (extra.body as object) ?? {},
    headers: {},
  } as unknown as Request;
}

async function run(
  guard: (req: Request, res: Response, next: NextFunction) => unknown,
  req: Request
): Promise<number | "next"> {
  let status: number | "next" = "next";
  const res = {
    status(code: number) {
      status = code;
      return res;
    },
    json: () => res,
  } as unknown as Response;
  let passed = false;
  await guard(req, res, () => {
    passed = true;
  });
  return passed ? "next" : status;
}

describe("canDelete per role", () => {
  it.each(ROLES)("%s", async (role) => {
    const unrestricted = role === "Admin" || role === "Developer";
    const owner = role === "Owner";
    const pos = role === "POS";
    const plain = await run(canDelete, request(role));
    const ownerProtected = await run(canDelete, request(role, { path: "/api/vouchers/7" }));
    const flagged = await run(canDelete, request(role, { session: { canDeleteRecords: true } }));
    expect(plain).toBe(unrestricted || owner ? "next" : 403);
    expect(ownerProtected).toBe(unrestricted ? "next" : 403);
    expect(flagged).toBe(pos ? 403 : "next");
  });

  it("answers 401 without a user", async () => {
    expect(await run(canDelete, { session: {} } as unknown as Request)).toBe(401);
  });
});

describe("canModifyDate per role", () => {
  const guard = canModifyDate();
  const at = (role: string, date: string | undefined, editDays?: number) =>
    run(
      guard,
      request(role, { method: "POST", body: date ? { voucherDate: date } : {}, session: { daybookEditDays: editDays } })
    );

  it.each(ROLES)("%s", async (role) => {
    const unrestricted = role === "Admin" || role === "Developer";
    const windowed = role === "Owner" || role === "Manager" || role === "ERP Tester";
    const todayOnly = role === "POS" || role === "Create Only";
    expect(await at(role, isoDay(0))).toBe("next");
    expect(await at(role, undefined)).toBe("next");
    const yesterdayNoWindow = await at(role, isoDay(1), 0);
    const yesterdayWindow = await at(role, isoDay(1), 3);
    const farPast = await at(role, isoDay(10), 3);
    if (unrestricted || (!windowed && !todayOnly)) {
      expect([yesterdayNoWindow, yesterdayWindow, farPast]).toEqual(["next", "next", "next"]);
    } else if (todayOnly) {
      expect([yesterdayNoWindow, yesterdayWindow, farPast]).toEqual([403, 403, 403]);
    } else {
      expect([yesterdayNoWindow, yesterdayWindow, farPast]).toEqual([403, "next", 403]);
    }
  });
});

describe("requireRole and checkPOSLocation per role", () => {
  const lists: string[][] = [["Admin"], ["Admin", "Owner"], ["Manager"], ["Owner", "Manager", "POS"], []];

  it.each(ROLES)("%s", async (role) => {
    for (const list of lists) {
      const allowed =
        role === "Developer" || list.includes(role) || (role === "ERP Tester" && list.includes("Manager"));
      expect(await run(requireRole(...list), request(role, { method: "GET" }))).toBe(allowed ? "next" : 403);
    }
    // Only POS is bound to its assigned locations; without a location id every role passes.
    const noLocation = { ...request(role, { method: "GET" }), params: {}, query: {} } as unknown as Request;
    expect(await run(checkPOSLocation, noLocation)).toBe("next");
  });
});
