import { describe, expect, it } from "vitest";
import { planPersonnelSync } from "../server/services/factory-attendance/personnelSyncPlan";
import {
  classifyPersonnelCommandReceipt,
  createNewPersonnelCommand,
  parsePersonnelCommandReceipt,
  queryPersonnelCommand,
  verifiedFaceScan,
} from "../server/services/factory-attendance/personnelSyncProtocol";

const now = 1_000_000;
const worker = { id: 1, kind: "worker" as const, name: "Ali", code: "W1" };
const employee = { id: 1, kind: "employee" as const, name: "Maya", code: "E1" };
const input = {
  now,
  roster: { complete: true, observedAt: now, pins: ["0001", "2"] },
  personnel: [worker, employee, worker],
  mappings: [{ workerId: 3, employeeId: null, deviceUserId: "3", active: false }],
  historicalPins: ["4"],
  maxPin: 100,
  maxNameBytes: 40,
};

describe("Personnel sync pilot", () => {
  it("allocates different stable candidate PINs for both employment types, avoiding existing and historical PINs", () => {
    expect(planPersonnelSync(input)).toEqual([
      { person: worker, status: "create", pin: "5" },
      { person: employee, status: "create", pin: "6" },
    ]);
  });
  it("retains a linked PIN without issuing an update or reassigning it", () => {
    const mappings = [{ workerId: 1, employeeId: null, deviceUserId: "0001", active: true }];
    expect(planPersonnelSync({ ...input, mappings })[0]).toEqual({ person: worker, status: "linked", pin: "0001" });
    expect(planPersonnelSync({ ...input, mappings: [{ ...mappings[0], active: false }] })[0]?.status).toBe("retired");
    expect(planPersonnelSync({ ...input, mappings: [{ ...mappings[0], deviceUserId: "999" }] })[0]?.status).toBe(
      "missing"
    );
  });
  it("fails closed when roster is incomplete, stale or pin capacity exhausted", () => {
    expect(() => planPersonnelSync({ ...input, roster: { ...input.roster, complete: false } })).toThrow();
    expect(() => planPersonnelSync({ ...input, now: now + 60_001 })).toThrow();
    expect(() => planPersonnelSync({ ...input, maxPin: 4 })).toThrow();
  });
  it("rejects invalid names and command injection", () => {
    const name = "Ali\nC:2:DATA DELETE USERINFO";
    expect(planPersonnelSync({ ...input, personnel: [{ ...worker, name }] })[0]?.status).toBe("invalid-name");
    expect(() => createNewPersonnelCommand(1, "123", name, 100)).toThrow();
    expect(() => createNewPersonnelCommand(1, "1\tPri=14", "Ali", 100)).toThrow();
    expect(() => createNewPersonnelCommand(1, "123", "Ali\tPri=14", 100)).toThrow();
    expect(() => createNewPersonnelCommand(1, "123", "علي", 5)).toThrow();
  });
  it("only emits restricted USERINFO commands for a new normal user", () => {
    expect(createNewPersonnelCommand(1, "123", "علي", 40)).toBe("C:1:DATA UPDATE USERINFO PIN=123\tName=علي\tPri=0\n");
    expect(queryPersonnelCommand(3, "0007")).toBe("C:3:DATA QUERY USERINFO PIN=0007\n");
  });
  it("classifies acknowledgement independently from enrollment", () => {
    expect(classifyPersonnelCommandReceipt(parsePersonnelCommandReceipt("ID=1&Return=0&CMD=DATA"))).toBe(
      "acknowledged"
    );
    expect(classifyPersonnelCommandReceipt(parsePersonnelCommandReceipt("ID=1&Return=-1&CMD=DATA"))).toBe("rejected");
    expect(() => parsePersonnelCommandReceipt("ID=1&Return=0&CMD=DATA&Face=secret")).toThrow();
    const scan = { verifyMode: 15, occurredAt: new Date(now) };
    expect(verifiedFaceScan(scan, [], new Date(now))).toBe(false);
    expect(verifiedFaceScan(scan, [15], new Date(now + 1))).toBe(false);
    expect(verifiedFaceScan(scan, [15], new Date(now))).toBe(true);
  });
});
