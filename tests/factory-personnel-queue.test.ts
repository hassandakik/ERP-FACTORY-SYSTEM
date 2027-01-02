import { describe, it, expect } from "vitest";
import { complete, receipt, checkReservations } from "../server/services/factory-attendance/provisionPersonnel";
import type { Provisioning } from "../shared/attendanceProvisioning";
describe("device provisioning", () => {
  it("requires fresh inventory matching terminal count", () => {
    const s = { snapshot: ["1", "2"], count: 2, countAt: 100000, snapshotAt: 100000 };
    expect(complete(s, 100001)).toBe(true);
    expect(complete({ ...s, count: 3 }, 100001)).toBe(false);
    expect(complete(s, 170000)).toBe(false);
  });
  it("keeps reservations separate from attendance links and ignores stale receipts", () => {
    const s: Provisioning = {
      jobs: [{ key: "worker:1", pin: "10001", name: "Test", attempts: 1, state: "sent", commandId: 90 }],
    };
    expect(checkReservations(s, [{ deviceUserId: "010001", kind: "employee", personId: 9 }])).toBe(false);
    receipt(s, 89, 0);
    expect(s.jobs?.[0]?.state).toBe("sent");
    receipt(s, 90, 0);
    receipt(s, 90, -1);
    expect(s.jobs?.[0]?.state).toBe("acknowledged");
  });
});

import { allocationPins, recoverUnsent } from "../server/services/factory-attendance/provisionPersonnel";
it("reserves without marking a pending PIN occupied on the same poll", () => {
  const occupied = new Set(["1"]);
  const jobs: NonNullable<Provisioning["jobs"]> = [
    { key: "worker:2", pin: "10001", name: "Test", state: "review", attempts: 0 },
    { key: "worker:3", pin: "10002", name: "Sent", state: "review", attempts: 1 },
  ];
  const s: Provisioning = { auto: true, jobs };
  expect(allocationPins(occupied, jobs)).toEqual(new Set(["1", "10001", "10002"]));
  expect(occupied.has("10001")).toBe(false);
  recoverUnsent(s);
  expect(s.jobs?.map((j) => j.state)).toEqual(["queued", "review"]);
  jobs[0].state = "review";
  recoverUnsent(s);
  expect(jobs[0].state).toBe("review");
});
