import assert from "node:assert/strict";
import test from "node:test";
import { isWithinCustomDeleteWindow } from "../shared/customDeleteWindow.ts";

test("one day allows only the current business calendar date", () => {
  assert.equal(isWithinCustomDeleteWindow(1, "2026-12-21", "2026-12-21"), true);
  assert.equal(isWithinCustomDeleteWindow(1, "2026-12-20", "2026-12-21"), false);
  assert.equal(isWithinCustomDeleteWindow(1, "2026-12-22", "2026-12-21"), false);
});

test("larger windows count today and previous days inclusively across month or year boundaries", () => {
  assert.equal(isWithinCustomDeleteWindow(7, "2026-12-28", "2027-01-03"), true);
  assert.equal(isWithinCustomDeleteWindow(7, "2026-12-27", "2027-01-03"), false);
  assert.equal(isWithinCustomDeleteWindow(2, "2024-02-29", "2024-03-01"), true);
});

test("limited grants refuse missing, invalid and future dates", () => {
  for (const date of [null, "", "2026-02-29", "2026-13-01", "2026-12-21T12:00:00Z", "2026-12-22"]) {
    assert.equal(isWithinCustomDeleteWindow(30, date, "2026-12-21"), false);
  }
  assert.equal(isWithinCustomDeleteWindow(30, "2026-12-21", "invalid"), false);
});

test("unlimited removes only the age limit and invalid durations fail closed", () => {
  assert.equal(isWithinCustomDeleteWindow(null, "2000-01-01", "2026-12-21"), true);
  for (const days of [0, -1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, undefined, "7"]) {
    assert.equal(isWithinCustomDeleteWindow(days, "2026-12-21", "2026-12-21"), false);
  }
});
