import { describe, expect, it } from "vitest";
import { recurrenceSchema, createScheduleSchema } from "../shared/reportBuilder/scheduleCommands";
import { nextScheduleOccurrence, dueScheduleOccurrence } from "../server/services/reportBuilder/automation-grant/scheduleRecurrence";
const d = (v: string) => new Date(v);
describe("report schedule calendar", () => {
  it("advances strictly after the last scheduled instant", () => {
    expect(
      nextScheduleOccurrence({ frequency: "daily", time: "09:30" }, "UTC", d("2026-11-24T09:30:00Z")).toISOString()
    ).toBe("2026-11-25T09:30:00.000Z");
  });
  it("honors the configured timezone, not the worker timezone", () => {
    expect(
      nextScheduleOccurrence(
        { frequency: "daily", time: "09:30" },
        "Asia/Beirut",
        d("2026-11-24T06:00:00Z")
      ).toISOString()
    ).toBe("2026-11-24T07:30:00.000Z");
  });
  it("uses explicit weekdays", () => {
    expect(
      nextScheduleOccurrence(
        { frequency: "weekly", time: "08:00", weekdays: [1, 3] },
        "UTC",
        d("2026-11-24T00:00:00Z")
      ).toISOString()
    ).toBe("2026-11-25T08:00:00.000Z");
  });
  it("skips missing numeric month days and supports last day", () => {
    expect(
      nextScheduleOccurrence(
        { frequency: "monthly", time: "08:00", day: 31 },
        "UTC",
        d("2026-01-31T08:00:00Z")
      ).toISOString()
    ).toBe("2026-03-31T08:00:00.000Z");
    expect(
      nextScheduleOccurrence(
        { frequency: "monthly", time: "08:00", day: "last" },
        "UTC",
        d("2028-01-31T08:00:00Z")
      ).toISOString()
    ).toBe("2028-02-29T08:00:00.000Z");
  });
  it("skips a nonexistent spring-forward local minute", () => {
    expect(
      nextScheduleOccurrence(
        { frequency: "daily", time: "02:30" },
        "America/New_York",
        d("2026-03-08T00:00:00Z")
      ).toISOString()
    ).toBe("2026-03-09T06:30:00.000Z");
  });
  it("chooses first repeated minute and does not repeat it", () => {
    const recurrence = { frequency: "daily", time: "01:30" } as const;
    const first = nextScheduleOccurrence(recurrence, "America/New_York", d("2026-11-01T00:00:00Z"));
    expect(first.toISOString()).toBe("2026-11-01T05:30:00.000Z");
    expect(nextScheduleOccurrence(recurrence, "America/New_York", first).toISOString()).toBe(
      "2026-11-02T06:30:00.000Z"
    );
  });
  it("bounds catchup and advances by original occurrence, not execution time", () => {
    const recurrence = { frequency: "daily", time: "08:00" } as const;
    const next = dueScheduleOccurrence(recurrence, "UTC", d("2026-01-01T08:00:00Z"), d("2026-11-24T09:00:00Z"));
    expect(next?.scheduledFor?.toISOString()).toBe("2026-11-23T08:00:00.000Z");
    expect(next?.nextRunAt.toISOString()).toBe("2026-11-24T08:00:00.000Z");
    expect(next?.skippedBacklog).toBe(true);
    expect(dueScheduleOccurrence(recurrence, "UTC", d("2026-11-25T08:00:00Z"), d("2026-11-24T09:00:00Z"))).toBeNull();
  });
  it("skips stale weekly backlog if no occurrence is in the catchup window", () => {
    const result = dueScheduleOccurrence(
      { frequency: "weekly", time: "08:00", weekdays: [1] },
      "UTC",
      d("2026-11-09T08:00:00Z"),
      d("2026-11-26T09:00:00Z")
    );
    expect(result?.scheduledFor).toBeNull();
    expect(result?.nextRunAt.toISOString()).toBe("2026-11-30T08:00:00.000Z");
  });
  it("rejects invalid recurrence and untrusted ownership or enablement", () => {
    expect(recurrenceSchema.safeParse({ frequency: "weekly", time: "08:00", weekdays: [1, 1] }).success).toBe(false);
    expect(recurrenceSchema.safeParse({ frequency: "daily", time: "24:00" }).success).toBe(false);
    const id = "00000000-0000-4000-8000-000000000001";
    const command = {
      name: "Daily report",
      templateId: id,
      versionId: id,
      timezone: "UTC",
      recurrence: { frequency: "daily", time: "08:00" },
    };
    expect(createScheduleSchema.safeParse(command).success).toBe(true);
    expect(createScheduleSchema.safeParse({ ...command, principalUserId: "other" }).success).toBe(false);
    expect(createScheduleSchema.safeParse({ ...command, enabled: true }).success).toBe(false);
  });
});
