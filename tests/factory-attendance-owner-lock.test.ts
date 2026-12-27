import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  attendanceSaveDates,
  canSkipAttendanceApproval,
} from "../client/src/pages/factory/factoryattendance/attendanceEditPolicy";
import type { Request, Response } from "express";

const { selectMock, passwordCheckMock } = vi.hoisted(() => ({
  selectMock: vi.fn(),
  passwordCheckMock: vi.fn(),
}));

vi.mock("../server/db", () => ({ db: { select: selectMock } }));
vi.mock("../server/routes/helpers/passwordHelpers", () => ({
  verifyPasswordBcryptOnly: passwordCheckMock,
}));

import { requireAttendanceEditApproval } from "../server/routes/factory/attendanceEditPolicy";
import { factoryAttendanceToday } from "../server/services/factory/attendanceEditPolicy";

function pastAttendanceDate(): string {
  return "2024-12-29"; // Previous month's Sunday must also be locked.
}

function requester(role: string): Request {
  return { session: { userId: "owner-user", currentRole: role }, user: { id: "owner-user" } } as Request;
}

function response() {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  return res as Response & typeof res;
}

function mockCompanyRequester(user: { id: string; username: string; active: boolean; role: string }) {
  const limit = vi.fn().mockResolvedValue([user]);
  const where = vi.fn().mockReturnValue({ limit });
  const innerJoin = vi.fn().mockReturnValue({ where });
  selectMock.mockReturnValueOnce({ from: vi.fn().mockReturnValue({ innerJoin }) });
}

describe("Factory attendance historical edit lock", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2025-01-06T10:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("saves an Owner's Sunday correction without resubmitting an unchanged Saturday", async () => {
    const dates = ["2025-01-04", "2025-01-05"];
    const initial = { "2025-01-04": true, "2025-01-05": false };
    const changed = { ...initial, "2025-01-05": true };
    const saved = attendanceSaveDates("Owner", dates, initial, changed);
    expect(saved).toEqual(["2025-01-05"]);
    expect(canSkipAttendanceApproval("Owner", saved)).toBe(true);
    expect(canSkipAttendanceApproval("Manager", saved)).toBe(false);
    expect(attendanceSaveDates("Manager", dates, initial, changed)).toEqual(dates);

    mockCompanyRequester({ id: "owner-user", username: "factory-owner", active: true, role: "Owner" });
    const result = await requireAttendanceEditApproval(requester("Owner"), response(), 42, saved, undefined);
    expect(result?.authorizationMethod).toBe("authenticated_role");
    expect(passwordCheckMock).not.toHaveBeenCalled();
  });

  it("allows weekdays and today without sending unchanged December dates", async () => {
    const dates = ["2024-12-31", "2025-01-01", "2025-01-06"];
    const initial = Object.fromEntries(dates.map((date) => [date, false]));
    const changed = { ...initial, "2025-01-01": true, "2025-01-06": true };
    const saved = attendanceSaveDates("Owner", dates, initial, changed);
    expect(saved).toEqual(dates.slice(1));
    expect(canSkipAttendanceApproval("Owner", saved)).toBe(true);
    mockCompanyRequester({ id: "owner-user", username: "factory-owner", active: true, role: "Owner" });
    const result = await requireAttendanceEditApproval(requester("Owner"), response(), 42, saved, undefined);
    expect(result?.authorizationMethod).toBe("authenticated_role");
    expect(passwordCheckMock).not.toHaveBeenCalled();
  });

  it("locks December at midnight in Beirut", () => {
    vi.setSystemTime(new Date("2024-12-31T21:59:59Z"));
    expect(canSkipAttendanceApproval("Owner", ["2024-12-29"])).toBe(true);
    vi.setSystemTime(new Date("2024-12-31T22:00:00Z"));
    expect(canSkipAttendanceApproval("Owner", ["2024-12-29"])).toBe(false);
  });

  it("rejects future dates within this month", async () => {
    const res = response();
    expect(canSkipAttendanceApproval("Owner", ["2025-01-07"])).toBe(false);
    await requireAttendanceEditApproval(requester("Owner"), res, 42, ["2025-01-07"], undefined);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("requires approval when edits span December and January", async () => {
    const saved = ["2024-12-29", "2025-01-04"];
    expect(canSkipAttendanceApproval("Owner", saved)).toBe(false);
    mockCompanyRequester({ id: "owner-user", username: "factory-owner", active: true, role: "Owner" });
    const res = response();
    await requireAttendanceEditApproval(requester("Owner"), res, 42, saved, undefined);
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it("requires an Admin password for previous months, including Sundays", async () => {
    mockCompanyRequester({ id: "owner-user", username: "factory-owner", active: true, role: "Owner" });
    const res = response();
    const result = await requireAttendanceEditApproval(requester("Owner"), res, 42, [pastAttendanceDate()], undefined);

    expect(result).toBeUndefined();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "ATTENDANCE_ADMIN_APPROVAL_REQUIRED",
        requiresAdminApproval: true,
      })
    );
    expect(passwordCheckMock).not.toHaveBeenCalled();
  });

  it("still allows same-day attendance without approval", async () => {
    const res = response();
    const result = await requireAttendanceEditApproval(
      requester("Owner"),
      res,
      42,
      [factoryAttendanceToday()],
      undefined
    );

    expect(result).toBeNull();
    expect(res.status).not.toHaveBeenCalled();
    expect(selectMock).not.toHaveBeenCalled();
  });

  it.each(["Admin", "Developer"])("allows an authenticated company %s without password", async (role) => {
    mockCompanyRequester({ id: "owner-user", username: "signed-in-user", active: true, role });
    const res = response();
    const result = await requireAttendanceEditApproval(requester(role), res, 42, [pastAttendanceDate()], undefined);
    expect(result).toEqual({
      id: "owner-user",
      username: "signed-in-user",
      authorizationMethod: "authenticated_role",
    });
    expect(passwordCheckMock).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("does not allow an inactive Admin to bypass approval", async () => {
    mockCompanyRequester({ id: "owner-user", username: "inactive-admin", active: false, role: "Admin" });
    const res = response();
    const result = await requireAttendanceEditApproval(requester("Admin"), res, 42, [pastAttendanceDate()], undefined);
    expect(result).toBeUndefined();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it("accepts a separately verified active company Admin for historical attendance", async () => {
    mockCompanyRequester({ id: "owner-user", username: "factory-owner", active: true, role: "Owner" });
    const admin = { id: "admin-user", username: "factory-admin", active: true, role: "Admin", password: "hash" };
    const limit = vi.fn().mockResolvedValue([admin]);
    const where = vi.fn().mockReturnValue({ limit });
    const innerJoin = vi.fn().mockReturnValue({ where });
    selectMock.mockReturnValueOnce({ from: vi.fn().mockReturnValue({ innerJoin }) });
    passwordCheckMock.mockResolvedValue(true);
    const res = response();

    const result = await requireAttendanceEditApproval(requester("Owner"), res, 42, [pastAttendanceDate()], {
      adminUsername: "factory-admin",
      adminPassword: "valid-password",
    });

    expect(result).toEqual({
      id: "admin-user",
      username: "factory-admin",
      authorizationMethod: "admin_password",
    });
    expect(passwordCheckMock).toHaveBeenCalledWith("valid-password", "hash");
    expect(res.status).not.toHaveBeenCalled();
  });

  it("rejects an Owner account presented as the approving Admin", async () => {
    const owner = { id: "owner-user", username: "factory-owner", active: true, role: "Owner", password: "hash" };
    const limit = vi.fn().mockResolvedValue([owner]);
    const where = vi.fn().mockReturnValue({ limit });
    const innerJoin = vi.fn().mockReturnValue({ where });
    mockCompanyRequester({ id: "owner-user", username: "factory-owner", active: true, role: "Owner" });
    selectMock.mockReturnValueOnce({ from: vi.fn().mockReturnValue({ innerJoin }) });
    const res = response();

    const result = await requireAttendanceEditApproval(requester("Owner"), res, 42, [pastAttendanceDate()], {
      adminUsername: "factory-owner",
      adminPassword: "password",
    });

    expect(result).toBeUndefined();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(passwordCheckMock).not.toHaveBeenCalled();
  });
});
