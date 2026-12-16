import { expect, it } from "vitest";
import {
  assertLockedFreightRevision,
  freightOnlyPatch,
} from "../server/services/intercompany/historical-linked-trade-edit/lockedFreightRevision";

const today = "2026-12-16";
const plan = { changed: ["freight"], goodsDelta: "0.00", totalDelta: "10.00" };
it.each(["10.00", "-10.00", "0.01"])("accepts freight movement %s", (totalDelta) => {
  expect(() => assertLockedFreightRevision({ ...plan, totalDelta }, false, false, today, today)).not.toThrow();
});

it("rejects line, payer, date and mixed-charge changes before beginning a revision", () => {
  for (const invalid of [
    undefined,
    { ...plan, changed: [] },
    { ...plan, changed: ["surcharge"] },
    { ...plan, changed: ["freight", "discount"] },
    { ...plan, goodsDelta: "-1.00" },
    { ...plan, totalDelta: "0.00" },
    { ...plan, totalDelta: "NaN" },
  ])
    expect(() => assertLockedFreightRevision(invalid, false, false, today, today)).toThrow();
  expect(() => assertLockedFreightRevision(plan, true, false, today, today)).toThrow();
  expect(() => assertLockedFreightRevision(plan, false, true, today, today)).toThrow();
  expect(() => assertLockedFreightRevision(plan, false, false, "2026-12-08", today)).toThrow();
});

it("preserves both POs' original non-freight columns, including nullable charges", () => {
  const after = { freight: "20.00", surcharge: "0.00", discount: "0.00" };
  const patch = freightOnlyPatch({ ...plan, after });
  expect(patch).toEqual({ freight: "20.00", chargesEdited: true });
  for (const surcharge of [null, "0.0001"]) {
    const po = { freight: "10.00", surcharge, discount: null, itemsTotal: "100.0000" };
    expect({ ...po, ...patch }).toEqual({ ...po, freight: "20.00", chargesEdited: true });
  }
  expect(freightOnlyPatch({ ...plan, after, goodsDelta: "1.00" })).toBeUndefined();
  expect(freightOnlyPatch({ ...plan, after, changed: ["freight", "discount"] })).toBeUndefined();
});
