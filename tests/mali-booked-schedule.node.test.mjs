import test from "node:test";
import assert from "node:assert/strict";
import {
  bookedRentVoucherNumber,
  calendarShares,
  maliBookedSchedule,
  verifyRentSources,
} from "../server/services/rental/maliBookedSchedule.ts";

const sample = {
  contract: 1,
  voucher: 7,
  entry: 20,
  cash: 21,
  paid: "2026-01-12",
  cents: 10001,
  unit: 1,
  name: "A",
  start: "2025-12-01",
  cfa: 20000,
  account: 10,
  count: 3,
};
const sources = [
  sample,
  { ...sample, contract: 2, entry: 22, cash: 23, unit: 2, start: "2026-01-15", cents: 10000 },
  { ...sample, voucher: 8, entry: 24, cash: 25, paid: "2026-03-01", cents: 9000 },
];
const schedule = maliBookedSchedule(sources);
test("different debit lines on a shared voucher retain independent cents", () => {
  assert.deepEqual(
    schedule[0].months.map((m) => m.usd),
    [3334, 3334, 3333]
  );
  assert.deepEqual(
    schedule[1].months.map((m) => m.usd),
    [3333, 3333, 3334]
  );
  for (const s of schedule)
    assert.equal(
      s.months.reduce((a, m) => a + m.usd, 0),
      s.cents
    );
});
test("completed cycles include prepayment, arrears and mid-month boundaries", () => {
  assert.deepEqual(
    schedule[0].months.map((m) => m.end),
    ["2025-12-31", "2026-01-31", "2026-02-28"]
  );
  assert.equal(schedule[1].months[0].end, "2026-02-14");
  assert.equal(schedule[2].months[0].end, "2026-03-31");
});
test("unreviewed source rows fail closed", () => {
  assert.throws(() => verifyRentSources(sources), /snapshot changed/);
  assert.throws(() => verifyRentSources([]), /snapshot changed/);
});
test("month-end postings span a year boundary and conserve cents", () => {
  const [a, b] = maliBookedSchedule([{ ...sample, start: "2026-11-15", count: 2, cents: 20000 }])[0].months;
  assert.deepEqual(calendarShares(a), [
    { date: "2026-11-30", cents: 5333 },
    { date: "2026-12-31", cents: 4667 },
  ]);
  assert.deepEqual(calendarShares(b), [
    { date: "2026-12-31", cents: 5484 },
    { date: "2027-01-31", cents: 4516 },
  ]);
  assert.deepEqual(calendarShares(schedule[0].months[0]), [{ date: "2025-12-31", cents: 3334 }]);
});
test("sixteenth to fifteenth uses actual days, including leap February", () => {
  const [a] = maliBookedSchedule([{ ...sample, start: "2028-02-16", count: 1, cents: 29001 }])[0].months;
  assert.deepEqual(calendarShares(a), [
    { date: "2028-02-29", cents: 14000 },
    { date: "2028-03-31", cents: 15001 },
  ]);
});
test("rental protection identities distinguish both halves and separate source lines", () => {
  const keys = ["source1", "source2", "source1/first", "source1/second", "source1/settle"];
  const numbers = keys.map((key) => bookedRentVoucherNumber("2026-12-31", key));
  assert.equal(new Set(numbers).size, keys.length);
  for (const value of numbers) assert.match(value, /^RENT-20261231-[a-f0-9]{20}$/);
  assert.equal(numbers[0], bookedRentVoucherNumber("2026-12-31", keys[0]));
});

test("Zakaria's reviewed January allocation recognizes the entire original USD payment on January 31", async () => {
  const { originalZakariaSnapshot } = await import("../server/services/rental/zakariaRentPeriod.ts");
  const original = { ...sample, contract: 56, start: "2026-12-16", cents: 50571, count: 1 };
  const corrected = { ...original, start: "2027-01-01" };
  assert.deepEqual(originalZakariaSnapshot(corrected), original);
  assert.deepEqual(originalZakariaSnapshot({ ...corrected, contract: 57 }), { ...corrected, contract: 57 });
  assert.deepEqual(originalZakariaSnapshot({ ...corrected, start: "2027-02-01" }), {
    ...corrected,
    start: "2027-02-01",
  });
  const [month] = maliBookedSchedule([corrected])[0].months;
  assert.deepEqual(month, { year: 2027, month: 1, end: "2027-01-31", usd: 50571 });
  assert.deepEqual(calendarShares(month), [{ date: "2027-01-31", cents: 50571 }]);
});
