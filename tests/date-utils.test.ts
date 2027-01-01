/**
 * Unit tests for server/lib/dateUtils.ts — the business-date helpers. The key
 * contract: getCompanyBusinessDate resolves "today" in the COMPANY's configured
 * timezone (the company-wide source of truth for date-scoped data), independent
 * of any user's clock; getClientDate reads the browser's X-Client-Date header, trusted only
 * within one day of the server date.
 *
 * A fixed system time makes the timezone boundaries deterministic.
 */
import type { Request } from "express";
import { businessDayOf, businessToday, getClientDate, getCompanyBusinessDate } from "../server/lib/dateUtils";

// 02:00 UTC — before midnight in the Americas, already mid-morning in Asia.
const FIXED = new Date("2026-01-15T02:00:00Z");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(FIXED);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("getCompanyBusinessDate", () => {
  it("returns UTC today when no timezone is configured", () => {
    expect(getCompanyBusinessDate(null)).toBe("2026-01-15");
    expect(getCompanyBusinessDate(undefined)).toBe("2026-01-15");
    expect(getCompanyBusinessDate("")).toBe("2026-01-15");
  });

  it("rolls back a day for a western timezone that is still on the 14th", () => {
    // 02:00 UTC = 21:00 (Jan 14) in New York (UTC-5).
    expect(getCompanyBusinessDate("America/New_York")).toBe("2026-01-14");
  });

  it("stays on the 15th for an eastern timezone", () => {
    // 02:00 UTC = 11:00 (Jan 15) in Tokyo (UTC+9).
    expect(getCompanyBusinessDate("Asia/Tokyo")).toBe("2026-01-15");
  });

  it("falls back to UTC today for an invalid timezone string", () => {
    expect(getCompanyBusinessDate("Not/ARealZone")).toBe("2026-01-15");
  });
});

describe("businessToday and businessDayOf", () => {
  it("moves to the next day at midnight in Beirut, not at midnight UTC", () => {
    vi.setSystemTime(new Date("2026-12-31T21:59:00Z"));
    expect(businessToday()).toBe("2026-12-31");
    vi.setSystemTime(new Date("2026-12-31T22:00:00Z"));
    expect(businessToday()).toBe("2027-01-01");
  });

  it("gives a stored moment the day it was in the company's timezone", () => {
    expect(businessDayOf("2026-07-31T21:30:00Z")).toBe("2026-08-01");
    expect(businessDayOf(new Date("2026-07-31T21:30:00Z"), "Africa/Bamako")).toBe("2026-07-31");
  });

  it("keeps the day of a date saved as midnight UTC, also west of Greenwich", () => {
    expect(businessDayOf("2026-08-01T00:00:00Z", "America/New_York")).toBe("2026-08-01");
  });
});

describe("getClientDate", () => {
  function reqWith(header?: string): Request {
    return {
      method: "POST",
      headers: header === undefined ? {} : { "x-client-date": header },
    } as Request;
  }

  it("returns a well-formed X-Client-Date header within a day of the server date verbatim", () => {
    // Every real timezone is within one calendar day of UTC.
    expect(getClientDate(reqWith("2026-01-14"))).toBe("2026-01-14");
    expect(getClientDate(reqWith("2026-01-15"))).toBe("2026-01-15");
    expect(getClientDate(reqWith("2026-01-16"))).toBe("2026-01-16");
  });

  it("ignores a header far from the server date (wrong browser clock or forged header)", () => {
    // Audit S-08: a till booting as 2019-01-01 used to post every document in 2019.
    expect(getClientDate(reqWith("2019-01-01"))).toBe("2026-01-15");
    expect(getClientDate(reqWith("2026-02-02"))).toBe("2026-01-15");
    expect(getClientDate(reqWith("2026-01-13"))).toBe("2026-01-15");
    expect(getClientDate(reqWith("2026-01-17"))).toBe("2026-01-15");
  });

  it("keeps any valid date on a read, where it only sets the caller's own view", () => {
    const read = (header: string) => {
      const headers: Request["headers"] = { "x-client-date": header };
      return { method: "GET", headers } as Request;
    };
    expect(getClientDate(read("2019-01-01"))).toBe("2019-01-01");
    expect(getClientDate(read("2026-02-30"))).toBe("2026-01-15");
    const writeHeaders: Request["headers"] = { "x-client-date": "2019-01-01" };
    const write = { method: "POST", headers: writeHeaders } as Request;
    expect(getClientDate(write)).toBe("2026-01-15");
  });

  it("ignores an impossible calendar day", () => {
    vi.setSystemTime(new Date("2026-03-01T12:00:00Z"));
    expect(getClientDate(reqWith("2026-02-30"))).toBe("2026-03-01");
    expect(getClientDate(reqWith("2026-02-28"))).toBe("2026-02-28");
  });

  it("falls back to UTC today when the header is missing", () => {
    expect(getClientDate(reqWith())).toBe("2026-01-15");
  });

  it("falls back to UTC today when the header is malformed", () => {
    expect(getClientDate(reqWith("02/02/2026"))).toBe("2026-01-15");
    expect(getClientDate(reqWith("2026-2-2"))).toBe("2026-01-15");
  });
});
