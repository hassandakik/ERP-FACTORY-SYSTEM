import test from "node:test";
import assert from "node:assert/strict";
import { maliBookedSchedule, verifyRentSources } from "../server/services/rental/maliBookedSchedule.ts";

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
