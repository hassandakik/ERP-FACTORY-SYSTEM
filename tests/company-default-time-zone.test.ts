/** A company with no timezone saved in Settings works on Beirut time. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { getCompanyBusinessDate } from "../server/lib/dateUtils";
import { companyTimeZone } from "../shared/companyTimeZone";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-31T22:30:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

it.each([[null], [undefined], [""], ["  "], ["Not/AZone"], ["browser"]])("uses Beirut when %j is saved", (saved) => {
  expect(companyTimeZone(saved)).toBe("Asia/Beirut");
  expect(getCompanyBusinessDate(saved)).toBe("2027-01-01");
});

it("keeps the timezone a company saved", () => {
  expect(companyTimeZone("Africa/Lagos")).toBe("Africa/Lagos");
  expect(getCompanyBusinessDate("Africa/Lagos")).toBe("2026-12-31");
  expect(getCompanyBusinessDate("UTC")).toBe("2026-12-31");
});
