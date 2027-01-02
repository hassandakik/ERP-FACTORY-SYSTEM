import { describe, expect, it } from "vitest";
import { directoryBatch } from "../shared/factoryAttendanceDirectory";
import { directoryUpdate, mergeDirectory } from "../server/services/factory-attendance/deviceDirectory";

describe("machine user metadata", () => {
  const now = new Date("2027-01-02T08:00:00Z");
  it("validates only exact names and IDs, no credentials or templates", () => {
    expect(directoryBatch.parse([{ deviceUserId: "0009", name: " Test " }])).toEqual([
      { deviceUserId: "0009", name: "Test" },
    ]);
    for (const extra of [{ password: "123" }, { template: "biometric" }, { card: "999" }]) {
      expect(directoryBatch.safeParse([{ deviceUserId: "0009", name: "Test", ...extra }]).success).toBe(false);
    }
    expect(
      directoryBatch.safeParse([
        { deviceUserId: "0009", name: "Test" },
        { deviceUserId: "0009", name: "Other" },
      ]).success
    ).toBe(false);
  });
  it("updates renamed users without altering the ID and removes stale entries", () => {
    expect(
      mergeDirectory(
        [
          { deviceUserId: "0009", name: "Old", seenAt: "2027-01-02T07:00:00Z" },
          { deviceUserId: "0010", name: "Stale", seenAt: "2026-12-30T07:00:00Z" },
        ],
        [{ deviceUserId: "0009", name: "New" }],
        now
      )
    ).toEqual([{ deviceUserId: "0009", name: "New", seenAt: now.toISOString() }]);
  });
  it("only returns the read-only query on an opted-in poll and throttles it", () => {
    const device = { userDirectory: [], directoryRequestedAt: null };
    expect(directoryUpdate(device, undefined, now).command).toBeNull();
    expect(directoryUpdate(device, { kind: "poll" }, now).command).toMatch(/^C:\d+:DATA QUERY USERINFO\n$/);
    expect(directoryUpdate({ ...device, directoryRequestedAt: now }, { kind: "poll" }, now).command).toBeNull();
  });
});

it("retains confirmed inventory through a single new hire readback after 24 hours", () => {
  const old = { deviceUserId: "1", name: "Old", seenAt: "2026-12-30T07:00:00Z" };
  expect(mergeDirectory([old], [{ deviceUserId: "10001", name: "New" }], new Date("2027-01-02"), ["1"])[0]).toEqual(
    old
  );
});
