import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { APPLICATION_LANGUAGE_STORAGE_KEY } from "@shared/applicationLanguageContract";
import { formatMoneyWithCode, formatNativeMoney, formatUsdOrZero, formatUsdReceipt } from "@/lib/moneyDisplay";
import {
  formatCount,
  formatDate,
  formatDatePattern,
  formatDateTime,
  formatDayMonth,
  formatDayMonthTime,
  formatFixed,
  formatMoney,
  formatNumber,
  formatPercent,
  formatScanClock,
  formatShortDate,
  formatStockBalance,
  formatTime,
  formatTrackingDay,
  formatTrimmed,
  formatWeekdayDate,
  formatZonedClock,
  resetFormatSettings,
  setFormatSettings,
  toIsoLocalDate,
  useFormatters,
} from "./index";
import { formatUsdTrimmed } from "@/lib/moneyDisplay";

afterEach(() => {
  resetFormatSettings();
  window.localStorage.removeItem(APPLICATION_LANGUAGE_STORAGE_KEY);
});

const DECEMBER_9 = new Date(2026, 11, 9, 14, 5);

describe("number formatters", () => {
  it("formats in the user's language with Latin digits", () => {
    expect(formatNumber(-1234567.5)).toBe("-1,234,567.5");
    expect(formatNumber(-1234567.5, { language: "fr" })).toBe("-1 234 567,5");
    expect(formatNumber(1234.5, { language: "ar" })).toMatch(/^‎?1,234\.5$/);
  });

  it("keeps fixed decimals, exact decimal strings and a placeholder for blanks", () => {
    expect(formatNumber(12, { minimumFractionDigits: 2, maximumFractionDigits: 2 })).toBe("12.00");
    expect(formatNumber("1.005", { maximumFractionDigits: 2 })).toBe("1.01");
    expect(formatNumber("12345678901234567.25")).toBe("12,345,678,901,234,567.25");
    expect(formatNumber(null)).toBe("0");
    expect(formatNumber("abc", { placeholder: "—" })).toBe("—");
  });

  it("shows the caller's text for zero and for a blank, and tells them apart", () => {
    const marks = { zero: "", placeholder: "—" };
    for (const zero of [0, -0, "0", "0.00"]) {
      expect(formatNumber(zero, marks)).toBe("");
      expect(formatCount(zero, marks)).toBe("");
    }
    for (const blank of [null, undefined, "", "abc"]) {
      expect(formatNumber(blank, marks)).toBe("—");
      expect(formatCount(blank, marks)).toBe("—");
      expect(formatCount(blank)).toBe("0");
    }
    // A small amount that rounds to 0 is still an amount.
    expect(formatCount(0.4, marks)).toBe("0");
    expect(formatNumber(0)).toBe("0");
  });

  it("shows cents only when there are some", () => {
    expect([1234, 1234.5, 0.005, 4.999, "12.50", null].map((n) => formatTrimmed(n))).toEqual([
      "1,234",
      "1,234.50",
      "0.01",
      "5",
      "12.50",
      "0",
    ]);
    expect(formatUsdTrimmed(1200)).toBe("$1,200");
    expect(formatUsdTrimmed(null)).toBe("$0");
  });

  it("formats counts, percentages and money", () => {
    expect(formatCount(1234.6)).toBe("1,235");
    expect(formatPercent(12.5)).toBe("12.5%");
    expect(formatPercent(12.5, { language: "fr" })).toBe("12,5 %");
    expect(formatMoney(1250.5, { currency: "USD", minimumFractionDigits: 2 })).toBe("$1,250.50");
    expect(formatMoney(1250.5, { currency: "USD", minimumFractionDigits: 2, language: "fr" })).toBe("$1 250,50");
    expect(formatMoney(250, { currency: "ZMW" })).toBe("K250.00");
  });

  it("keeps the same decimals for whole, blank and invalid values", () => {
    expect(formatFixed(1234)).toBe("1,234.00");
    expect(formatFixed("1234.5")).toBe("1,234.50");
    expect(formatFixed(12.345, 1)).toBe("12.3");
    for (const blank of [null, undefined, "", "abc", Number.NaN]) {
      expect(formatFixed(blank)).toBe("0.00");
      expect(formatFixed(blank, 0)).toBe("0");
      expect(formatUsdOrZero(blank)).toBe("$0.00");
    }
    expect(formatUsdOrZero("1234.5")).toBe("$1,234.50");
    expect(formatUsdOrZero(1234.5, 0)).toBe("$1,235");
  });

  it("shows dollars with their sign and other currencies with their code", () => {
    expect(formatMoneyWithCode("1234.5", "USD")).toBe("$1,234.50");
    expect(formatMoneyWithCode(-3, "USD")).toBe("$-3.00");
    expect(formatMoneyWithCode("1234.5", "EUR")).toBe("EUR 1,234.50");
    expect(formatMoneyWithCode(null, "EUR")).toBe("EUR 0.00");
  });

  it("prints receipt dollars the same in every language", () => {
    setFormatSettings({ language: "fr" });
    expect(formatUsdReceipt(1250)).toBe("$1,250");
    expect(formatUsdReceipt(-1250.5)).toBe("$1,250.50");
  });

  it("follows the language the provider last set", () => {
    setFormatSettings({ language: "fr" });
    expect(formatNumber(1234.5)).toBe("1 234,5");
    expect(formatNumber(1234.5, { language: "en" })).toBe("1,234.5");
  });
});

describe("shared helpers routed through the module", () => {
  it("make numbers and moneyDisplay follow the interface language", () => {
    setFormatSettings({ language: "fr" });
    expect(formatNumber(1234.5)).toBe("1 234,5");
    expect(formatNativeMoney(1234.5, "USD")).toBe("$ 1 234,50");
  });

  it("lets a US dollar rate keep more than two decimals", () => {
    expect(formatNativeMoney(0.123456, "USD", 6)).toBe("$ 0.123456");
    expect(formatNativeMoney(1.5, "USD", 6)).toBe("$ 1.50");
    expect(formatNativeMoney(1.239, "USD")).toBe("$ 1.24");
  });

  it("shows 0 instead of NaN for a count that is not a number", () => {
    expect(formatCount("not a number")).toBe("0");
    expect(formatCount("1234.6")).toBe("1,235");
  });
});

describe("date formatters", () => {
  it("follows the user's date-format setting", () => {
    expect(formatDate("2026-12-09")).toBe("12/09/2026");
    expect(formatDate("2026-12-09", { dateFormat: "DD/MM/YYYY" })).toBe("09/12/2026");
    setFormatSettings({ dateFormat: "DD/MM/YYYY" });
    expect(formatDate(DECEMBER_9)).toBe("09/12/2026");
    expect(formatShortDate(DECEMBER_9)).toBe("9/Dec/26");
  });

  it("writes month names and the clock in the user's language", () => {
    expect(formatDatePattern(DECEMBER_9, "dd MMM yyyy")).toBe("09 Dec 2026");
    expect(formatDatePattern(DECEMBER_9, "dd MMM yyyy", { language: "fr" })).toBe("09 déc. 2026");
    expect(formatDatePattern(DECEMBER_9, "dd MMMM yyyy", { language: "ar" })).toBe("09 ديسمبر 2026");
    expect(formatTime(DECEMBER_9)).toBe("02:05 PM");
    expect(formatTime(DECEMBER_9, { language: "fr" })).toBe("14:05");
    expect(formatDateTime(DECEMBER_9)).toBe("12/09/2026, 02:05 PM");
  });

  it("returns the value as text, or the placeholder, when it is not a date", () => {
    expect(formatDate("not a date")).toBe("not a date");
    expect(formatDate(null, { placeholder: "—" })).toBe("—");
    expect(formatTime("")).toBe("");
  });

  it("writes the local calendar day exactly like toLocaleDateString('en-CA')", () => {
    for (const date of [DECEMBER_9, new Date(2026, 0, 1, 0, 0), new Date(2024, 1, 29, 23, 59), new Date(Number.NaN)]) {
      expect(toIsoLocalDate(date)).toBe(date.toLocaleDateString("en-CA"));
    }
  });

  it.each([
    ["MM/DD/YYYY", "12/09/26", "Dec 9", "Dec 9, 02:05 PM", "Wed, 12/09/2026", "12/09, 14:05", "12/09/2026, 14:05:00"],
    ["DD/MM/YYYY", "09/12/26", "9 Dec", "9 Dec, 02:05 PM", "Wed, 09/12/2026", "09/12, 14:05", "09/12/2026, 14:05:00"],
  ] as const)("orders every kind of date as %s", (dateFormat, tracking, day, moment, weekday, clock, scan) => {
    setFormatSettings({ dateFormat });
    expect(formatTrackingDay("2026-12-09")).toBe(tracking);
    expect(formatTrackingDay("2026-12-09T23:30:00.000Z")).toBe(tracking);
    expect(formatDayMonth("2026-12-09")).toBe(day);
    expect(formatDayMonthTime(DECEMBER_9)).toBe(moment);
    expect(formatWeekdayDate("2026-12-09")).toBe(weekday);
    const inBeirut = new Date("2026-12-09T12:05:00Z");
    expect(formatZonedClock(inBeirut, "Asia/Beirut")).toBe(clock);
    expect(formatScanClock(inBeirut, "Asia/Beirut", true)).toBe(scan);
  });

  it("keeps an unreadable date as it is, and a dash for a missing tracking day", () => {
    for (const write of [formatDayMonth, formatDayMonthTime, formatWeekdayDate]) expect(write("soon")).toBe("soon");
    for (const empty of [null, undefined, "", "soon"]) expect(formatTrackingDay(empty)).toBe("—");
  });

  it("writes stock balances with two decimals and their unit, blank at zero", () => {
    expect(formatStockBalance(1250.5)).toBe("1,250.50 BL");
    expect(formatStockBalance(-3, "KG")).toBe("-3.00 KG");
    expect(formatStockBalance(0)).toBe("");
  });
});

describe("useFormatters", () => {
  it("keeps a stored day on that day and shows a dash for a blank or unreadable one", () => {
    const { formatDateOrDash } = renderHook(() => useFormatters()).result.current;
    expect(formatDateOrDash("2026-12-09")).toBe("12/09/2026");
    for (const empty of [null, undefined, "", "soon"]) expect(formatDateOrDash(empty)).toBe("—");
  });

  it("binds the formatters to the stored interface language outside the providers", () => {
    window.localStorage.setItem(APPLICATION_LANGUAGE_STORAGE_KEY, "fr");
    const { result } = renderHook(() => useFormatters());
    expect(result.current.language).toBe("fr");
    expect(result.current.formatNumber(1234.5)).toBe("1 234,5");
    expect(result.current.formatDatePattern(DECEMBER_9, "d MMMM")).toBe("9 décembre");
  });
});
