import { resumeReadback } from "../server/services/factory-attendance/terminalNameUpdate";
import { expect, it } from "vitest";
import { displayName, displayUpdate } from "../server/services/factory-attendance/terminalDisplayName";
import {
  advanceLabel,
  acceptDisplayResponse,
  eligibleLabel,
} from "../server/services/factory-attendance/terminalNameUpdate";
import type { ProvisionJob, Provisioning } from "../shared/attendanceProvisioning";
const serial = "UQV6261601614";
const arabic = "علي رامي حسن";
const alias = "Ali Rami Hassan";
it("limits the spelling to the configured machine and supports future Arabic names", () => {
  expect(displayName(serial, arabic)).toBe(alias);
  expect(displayName(serial, "إبراهيم الظاهر")).toBe("Ibrahim Al Daher");
  expect(displayName(serial, "حُسَيْن")).toBe("Hussein");
  expect(displayName(serial, "مازن")).toMatch(/^[a-z]+$/i);
  expect(displayName("other", arabic)).toBe(arabic);
  expect(displayName(serial, "Jo Brown")).toBe("Jo Brown");
});
it("does not rename an already converted or conflicting PIN", () => {
  const job: ProvisionJob = { pin: "10033", key: "worker:1", name: arabic, state: "verified", attempts: 1 };
  const d = {
    provisioning: {},
    serialNumber: serial,
    userDirectory: [{ deviceUserId: job.pin, name: arabic, seenAt: "" }],
  };
  expect(eligibleLabel(d, job)).toBe(true);
  expect(eligibleLabel(d, { ...job, pin: "10034" })).toBe(false);
  d.userDirectory[0].name = alias;
  expect(eligibleLabel(d, job)).toBe(false);
});
it("requires a matching read, writes only a name once and verifies its readback", () => {
  const job: ProvisionJob = {
    pin: "10033",
    key: "worker:1",
    name: arabic,
    state: "verified",
    attempts: 1,
    displayName: alias,
    rename: { checkedAt: 100 },
  };
  const s: Provisioning = { jobs: [job] };
  const report = (name: string) =>
    acceptDisplayResponse(s, { kind: "upsert", users: [{ deviceUserId: job.pin, name }] });
  expect(advanceLabel(s, job, 101)).toBeNull();
  report(arabic);
  expect(advanceLabel(s, job, 102)).toBe("C:10000001:DATA UPDATE USERINFO PIN=10033\tName=Ali Rami Hassan\n");
  expect(advanceLabel(s, job, 103)).toBe("C:10000002:DATA QUERY USERINFO PIN=10033\n");
  report(alias);
  expect(job.rename?.verified).toBe(true);
  expect(advanceLabel(s, job, 104)).toBeNull();
  expect(job.name).toBe(arabic);
  expect(() => displayUpdate(123, job.pin, "Test\tPri=2")).toThrow();
});
it("stops on stale or mismatched evidence", () => {
  for (const rename of [
    { checkedAt: 12, originalMatched: false },
    { checkedAt: 1, originalMatched: true, result: -1 },
    { checkedAt: 1, originalMatched: true },
  ]) {
    const job: ProvisionJob = {
      pin: "10034",
      key: "worker:2",
      state: "verified",
      attempts: 1,
      name: arabic,
      displayName: alias,
      rename,
    };
    expect(advanceLabel({}, job, rename.result === -1 || !rename.originalMatched ? 15 : 61000)).toBeNull();
    expect(job.rename?.verified).toBe(false);
  }
});
it("reconciles a disconnected terminal with one read and no second write", () => {
  const job: ProvisionJob = {
    pin: "10003",
    key: "worker:3",
    name: arabic,
    displayName: alias,
    state: "verified",
    attempts: 1,
    rename: { checkedAt: 1, originalMatched: true, sentAt: 3, result: 0, verified: false },
  };
  const s = { jobs: [job] };
  expect(resumeReadback(s, 70000)).toBe("C:10000001:DATA QUERY USERINFO PIN=10003\n");
  expect(resumeReadback(s, 70001)).toBeNull();
  acceptDisplayResponse(s, { kind: "upsert", users: [{ deviceUserId: job.pin, name: alias }] });
  expect(job.rename?.verified).toBe(true);
});
