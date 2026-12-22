import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { APPLICATION_LANGUAGE_STORAGE_KEY } from "@shared/applicationLanguageContract";
import {
  formatCount as legacyFormatCount,
  formatCurrencyWithLabel,
  formatNumber as legacyFormatNumber,
} from "@/lib/formatNumber";
import { formatNativeMoney } from "@/lib/moneyDisplay";
import {
  formatCount,
  formatDate,
  formatDatePattern,
  formatDateTime,
  formatDateTimeInZone,
  formatMoney,
  formatNumber,
  formatPercent,
  formatShortDate,
  formatTime,
  formatTimeInZone,
  resetFormatSettings,
  setFormatSettings,
  toIsoLocalDate,
  useFormatters,
} from "./index";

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

  it("formats counts, percentages and money", () => {
    expect(formatCount(1234.6)).toBe("1,235");
    expect(formatPercent(12.5)).toBe("12.5%");
    expect(formatPercent(12.5, { language: "fr" })).toBe("12,5 %");
    expect(formatMoney(1250.5, { currency: "USD", minimumFractionDigits: 2 })).toBe("$1,250.50");
    expect(formatMoney(1250.5, { currency: "USD", minimumFractionDigits: 2, language: "fr" })).toBe("$1 250,50");
    expect(formatMoney(250, { currency: "ZMW" })).toBe("K250.00");
  });

  it("follows the language the provider last set", () => {
    setFormatSettings({ language: "fr" });
    expect(formatNumber(1234.5)).toBe("1 234,5");
    expect(formatNumber(1234.5, { language: "en" })).toBe("1,234.5");
  });
});

describe("shared helpers routed through the module", () => {
  it("make lib/formatNumber and moneyDisplay follow the interface language", () => {
    setFormatSettings({ language: "fr" });
    expect(legacyFormatNumber(1234.5)).toBe("1 234,5");
    expect(formatCurrencyWithLabel(1234.5, "USD")).toBe("$ 1 234,50");
    expect(formatNativeMoney(1234.5, "USD")).toBe("$ 1 234,50");
  });

  it("shows 0 instead of NaN for a count that is not a number", () => {
    expect(legacyFormatCount("not a number")).toBe("0");
    expect(legacyFormatCount("1234.6")).toBe("1,235");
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
});

describe("fixed time zone formats", () => {
  it("shows the workplace's clock whatever the viewer's language and date format", () => {
    const instant = "2026-12-09T22:05:09Z";
    for (const language of ["en", "fr", "ar"] as const) {
      setFormatSettings({ language, dateFormat: "MM/DD/YYYY" });
      expect(formatTimeInZone(instant, "Asia/Beirut")).toBe("00:05:09");
      expect(formatDateTimeInZone(instant, "Asia/Beirut")).toBe("10/12/2026, 00:05:09");
      expect(formatDateTimeInZone(instant, "UTC")).toBe("09/12/2026, 22:05:09");
    }
  });

  it("shows the placeholder for a blank or invalid time", () => {
    expect(formatTimeInZone(null, "Asia/Beirut", { placeholder: "—" })).toBe("—");
    expect(formatDateTimeInZone("not a date", "Asia/Beirut", { placeholder: "—" })).toBe("—");
    expect(formatTimeInZone("", "UTC")).toBe("");
  });
});

describe("useFormatters", () => {
  it("binds the formatters to the stored interface language outside the providers", () => {
    window.localStorage.setItem(APPLICATION_LANGUAGE_STORAGE_KEY, "fr");
    const { result } = renderHook(() => useFormatters());
    expect(result.current.language).toBe("fr");
    expect(result.current.formatNumber(1234.5)).toBe("1 234,5");
    expect(result.current.formatDatePattern(DECEMBER_9, "d MMMM")).toBe("9 décembre");
  });
});
