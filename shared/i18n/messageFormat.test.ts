import { describe, expect, it } from "vitest";
import type { ApplicationLanguage } from "../applicationLanguageContract";
import { formatMessage, formatMessageParts, interpolateMessage, selectPluralCategory } from "./messageFormat";

const catalogs: Record<ApplicationLanguage, Record<string, string>> = {
  en: {
    greeting: "Hello {name}",
    items_one: "{count} item",
    items_other: "{count} items",
    englishOnly: "Only in English ({count})",
  },
  fr: {
    greeting: "Bonjour {name}",
    items_one: "{count} article",
    items_other: "{count} articles",
  },
  ar: {
    greeting: "مرحبا {name}",
    items_zero: "لا عناصر",
    items_one: "عنصر واحد",
    items_two: "عنصران",
    items_few: "{count} عناصر",
    items_many: "{count} عنصرًا",
    items_other: "{count} عنصر",
  },
};
const lookup = (key: string, language: ApplicationLanguage) => catalogs[language][key];

describe("messageFormat", () => {
  it("interpolates named parameters and keeps unknown placeholders visible", () => {
    expect(formatMessage(lookup, "greeting", "fr", { name: "Amina" })).toBe("Bonjour Amina");
    expect(interpolateMessage("{a} and {b}", { a: "x" }, "en")).toBe("x and {b}");
  });

  it("selects all six Arabic plural categories", () => {
    const counts = [0, 1, 2, 3, 11, 100];
    expect(counts.map((n) => selectPluralCategory(n, "ar"))).toEqual(["zero", "one", "two", "few", "many", "other"]);
    expect(counts.map((count) => formatMessage(lookup, "items", "ar", { count }))).toEqual([
      "لا عناصر",
      "عنصر واحد",
      "عنصران",
      "3 عناصر",
      "11 عنصرًا",
      "100 عنصر",
    ]);
  });

  it("uses French plural rules (0 and 1 are singular) and language number separators", () => {
    expect(formatMessage(lookup, "items", "fr", { count: 0 })).toBe("0 article");
    expect(formatMessage(lookup, "items", "fr", { count: 1234 })).toBe("1 234 articles");
    expect(formatMessage(lookup, "items", "en", { count: 1234 })).toBe("1,234 items");
    // Arabic keeps Latin digits.
    expect(formatMessage(lookup, "items", "ar", { count: 1234 })).toMatch(/^1[,٬]234 عنصرًا$/);
  });

  it("falls back to English, then to the key", () => {
    expect(formatMessage(lookup, "englishOnly", "ar", { count: 2 })).toBe("Only in English (2)");
    expect(formatMessage(lookup, "missing.key", "fr")).toBe("missing.key");
  });

  it("writes non-count numbers as-is so ids and years are not regrouped", () => {
    expect(interpolateMessage("Invoice {id} of {year}", { id: 12345, year: 2026 }, "en")).toBe("Invoice 12345 of 2026");
  });

  it("splits around placeholders and keeps rich values untouched", () => {
    const icon = { kind: "element" };
    expect(formatMessageParts(lookup, "greeting", "fr", { name: icon })).toEqual(["Bonjour ", icon]);
    expect(formatMessageParts(lookup, "items", "en", { count: 2000 })).toEqual([2000, " items"]);
  });
});
