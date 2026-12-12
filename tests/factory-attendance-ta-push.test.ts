import { describe, expect, it } from "vitest";
import {
  attendanceOptions,
  createAttendanceTimeResolver,
  parseAttendanceLog,
  validDeviceTimezone,
} from "../server/services/factory-attendance/taPushProtocol";
import {
  attendanceBearer,
  createDeviceCredential,
  hashDeviceCredential,
  matchesDeviceCredential,
} from "../server/services/factory-attendance/deviceCredential";
import { attendanceDeviceAction } from "../shared/factoryAttendanceDeviceContract";

describe("Factory TA Push attendance-only protocol", () => {
  it("parses PIN, wall time, punch, verification, work code; preserves leading zeros", () => {
    expect(
      parseAttendanceLog("0007\t2026-12-12 08:00:01\t0\t15\t0\t0\t0\r\nPIN=0008\t2026-12-12 17:00:00\t1\t15")
    ).toEqual([
      { deviceUserId: "0007", deviceLocalAt: "2026-12-12 08:00:01", punchState: 0, verifyMode: 15, workCode: "0" },
      { deviceUserId: "0008", deviceLocalAt: "2026-12-12 17:00:00", punchState: 1, verifyMode: 15, workCode: "" },
    ]);
  });
  it.each([
    "FACE PIN=1 TMP=abc",
    "a\t2026-02-30 08:00:00\t0\t15",
    "a\t2026-12-12 08:00:00\tface\t15",
    "a\t2026-12-12 08:00:00\t0\t15\t0\tTMP=abc",
  ])("rejects malformed or non-attendance data", (body) => {
    expect(() => parseAttendanceLog(body)).toThrow();
  });
  it("preserves actual UTC and does not guess ambiguous DST timestamps", () => {
    expect(createAttendanceTimeResolver("Asia/Beirut")("2026-12-12 08:00:00")?.toISOString()).toBe(
      "2026-12-12T06:00:00.000Z"
    );
    const ny = createAttendanceTimeResolver("America/New_York");
    expect(ny("2026-11-01 01:30:00")).toBeNull();
    expect(ny("2026-03-08 02:30:00")).toBeNull();
    expect(validDeviceTimezone("invalid")).toBe(false);
  });
  it("requests attendance logs only", () => {
    const options = attendanceOptions("TEST-001");
    expect(options).toContain("TransFlag=TransData AttLog\n");
    expect(options).toContain("ATTLOGStamp=None\n");
    expect(options).not.toMatch(/Enroll|AttPhoto|BIODATA/);
  });
  it("authenticates a strong bearer and not serial or a browser session", () => {
    const token = createDeviceCredential();
    expect(attendanceBearer(`Bearer ${token}`)).toBe(token);
    expect(attendanceBearer("Bearer TEST-001")).toBeNull();
    expect(matchesDeviceCredential(token, hashDeviceCredential(token))).toBe(true);
    expect(matchesDeviceCredential(createDeviceCredential(), hashDeviceCredential(token))).toBe(false);
  });
  it("does not accept unknown action fields or invalid mapping ids", () => {
    expect(
      attendanceDeviceAction.safeParse({
        action: "map",
        companyId: 1,
        deviceId: 2,
        mappings: [{ deviceUserId: "0001", kind: "worker", personId: 3 }],
      }).success
    ).toBe(true);
    expect(
      attendanceDeviceAction.safeParse({
        action: "map",
        companyId: 1,
        deviceId: 2,
        mappings: [{ deviceUserId: "0001", kind: "worker", personId: 0 }],
      }).success
    ).toBe(false);
    expect(
      attendanceDeviceAction.safeParse({
        action: "enable",
        companyId: 1,
        deviceId: 2,
        enabled: true,
        credentialHash: "x",
      }).success
    ).toBe(false);
  });
});
