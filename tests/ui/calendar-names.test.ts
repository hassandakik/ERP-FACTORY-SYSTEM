/** Month and weekday names follow the chosen language; month 1 is January, weekday 0 is Sunday. */
import { monthShortName, weekdayName } from "@/lib/format/dates";
import { resetFormatSettings, setFormatSettings } from "@/lib/format/formatSettings";

afterEach(() => resetFormatSettings());

it("names months and weekdays in English by default", () => {
  expect(monthShortName(1)).toBe("Jan");
  expect(monthShortName(12)).toBe("Dec");
  expect(weekdayName(0)).toBe("Sunday");
  expect(weekdayName(6, "short")).toBe("Sat");
});

it("leaves a month outside the calendar blank", () => {
  expect(monthShortName(0)).toBe("");
  expect(monthShortName(13)).toBe("");
});

it("follows the user's language", () => {
  setFormatSettings({ language: "fr" });
  expect(weekdayName(1)).toBe("lundi");
  expect(monthShortName(8)).toBe("août");
});
