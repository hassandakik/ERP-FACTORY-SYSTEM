/**
 * Serialising a location's WhatsApp stock-report schedule
 * (server/routes/location/locationWhatsappScheduleRoutesHelpers.ts): stored
 * row defaults and the next send time the settings screen shows.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  defaultSchedule,
  isValidTimezone,
  serializeSchedule,
} from "../server/routes/location/locationWhatsappScheduleRoutesHelpers";

describe("serializeSchedule defaults", () => {
  it("fills every unset column with the documented default", () => {
    expect(serializeSchedule({ last_scheduled_for: 20261201 }, 4)).toEqual({
      ...defaultSchedule(4),
      lastScheduledFor: "20261201",
    });
  });

  it("keeps stored values and normalises ids, dates and flags", () => {
    expect(
      serializeSchedule(
        {
          enabled: false,
          timezone: "UTC",
          send_time: "07:30:00",
          frequency: "selected_days",
          days_of_week: ["1", "3"],
          include_cost: true,
          include_zero_stock: true,
          include_negative_stock: false,
          stock_group_id: "8",
          category_id: 9,
          last_attempt_at: "2026-12-01T07:30:00Z",
          last_sent_at: new Date("2026-12-01T07:31:00Z"),
          last_scheduled_for: "2026-12-01T00:00:00",
          last_status: "sent",
          last_error: "",
        },
        5
      )
    ).toEqual({
      locationId: 5,
      enabled: false,
      frequency: "selected_days",
      daysOfWeek: [1, 3],
      sendTime: "07:30",
      timezone: "UTC",
      includeCost: true,
      includeZeroStock: true,
      includeNegativeStock: false,
      stockGroupId: 8,
      categoryId: 9,
      lastAttemptAt: "2026-12-01T07:30:00.000Z",
      lastSentAt: "2026-12-01T07:31:00.000Z",
      lastScheduledFor: "2026-12-01",
      lastStatus: "sent",
      lastError: "",
      nextSendAt: null,
    });
  });

  it("validates IANA time zones", () => {
    expect(isValidTimezone("Africa/Lubumbashi")).toBe(true);
    expect(isValidTimezone("Mars/Olympus")).toBe(false);
  });
});

describe("next send time", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Tuesday 1 December 2026, 10:00 UTC.
    vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("sends later today at the default 18:00 in the default zone", () => {
    expect(serializeSchedule({ enabled: true }, 1).nextSendAt).toBe("2026-12-01T16:00:00.000Z");
  });

  it("sends now when today's time has passed and today was not sent yet", () => {
    expect(serializeSchedule({ enabled: true, timezone: "UTC", send_time: "09:00" }, 1).nextSendAt).toBe(
      "2026-12-01T10:00:00.000Z"
    );
  });

  it("moves to the next allowed day when today was already sent or is not selected", () => {
    const sentToday = { enabled: true, timezone: "UTC", send_time: "09:00", last_scheduled_for: "2026-12-01" };
    expect(serializeSchedule(sentToday, 1).nextSendAt).toBe("2026-12-02T09:00:00.000Z");
    const fridays = {
      enabled: true,
      timezone: "UTC",
      send_time: "09:00",
      frequency: "selected_days",
      days_of_week: [5],
    };
    expect(serializeSchedule(fridays, 1).nextSendAt).toBe("2026-12-04T09:00:00.000Z");
  });

  it("has no next send for selected days without any day or an unknown zone", () => {
    const noDays = { enabled: true, frequency: "selected_days", days_of_week: "Mon" };
    expect(serializeSchedule(noDays, 1)).toMatchObject({ daysOfWeek: [0, 1, 2, 3, 4, 5, 6], nextSendAt: null });
    expect(serializeSchedule({ enabled: true, timezone: "Mars/Olympus" }, 1).nextSendAt).toBeNull();
  });
});
