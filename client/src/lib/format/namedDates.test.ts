import { afterEach, describe, expect, it } from "vitest";
import { resetFormatSettings, setFormatSettings } from "./formatSettings";
import { formatNamedDate, formatTimeAgo } from "./namedDates";
import { localizeTrainingText } from "@/training/localizeTrainingTopic";

describe("dates and times in the interface language", () => {
  afterEach(resetFormatSettings);

  it.each([
    ["en", "December 2026", "5m ago"],
    ["fr", "décembre 2026", "il y a 5 min"],
    ["ar", "ديسمبر", "قبل 5"],
  ] as const)("writes month names and elapsed time in %s", (language, month, ago) => {
    setFormatSettings({ language });
    expect(formatNamedDate("2026-12-26", "monthYear")).toContain(month);
    expect(formatTimeAgo(330).replace(/\s/g, " ")).toContain(ago);
  });

  it("shows nothing for a missing or invalid date", () => {
    expect(formatNamedDate("not a date", "month")).toBe("");
  });

  it("translates a generated training guide around the page name", () => {
    const names = (name: string) => (name === "Accounts" ? "Comptes" : null);
    expect(localizeTrainingText("How to use Accounts.", "fr", names)).toBe("Comment utiliser Comptes.");
    expect(localizeTrainingText("How to use Accounts.", "en", names)).toBe("How to use Accounts.");
  });
});
