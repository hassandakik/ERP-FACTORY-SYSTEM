import { expect, it } from "vitest";
import { nextProbe, acceptInfo, recordVerifiedPin } from "../server/services/factory-attendance/terminalInventory";
import type { Provisioning, ProvisionJob } from "../shared/attendanceProvisioning";
it("requires correlated capacity, requests just the new PIN and never issues a full query", () => {
  const job: ProvisionJob = { key: "worker:11", name: "Test", state: "queued", attempts: 0, pin: "10001" };
  const s: Provisioning = { jobs: [job] };
  const d = {
    provisioning: s,
    userDirectory: [{ deviceUserId: "1", name: "Other", seenAt: new Date().toISOString() }],
    firmwareVersion: null,
  };
  const now = 2000000;
  expect(nextProbe(d, now)).toBe("C:10000001:INFO\n");
  const info = { kind: "info" as const, id: 10000001, count: 1, capacity: 100, firmware: "1.1.9" };
  acceptInfo(d, { ...info, id: 1 }, now);
  expect(nextProbe(d, now)).toBeNull();
  acceptInfo(d, info, now);
  expect(nextProbe(d, now)).toBeUndefined();
  job.state = "sent";
  job.sentAt = now;
  expect(nextProbe(d, now)).toBe("C:10000002:DATA QUERY USERINFO PIN=10001\n");
  expect(nextProbe(d, now)).toBeNull();
  job.state = "verified";
  recordVerifiedPin(s, job, now);
  expect(s.snapshot).toEqual(["1", "10001"]);
  expect(nextProbe(d, now)).toBeNull();
});
