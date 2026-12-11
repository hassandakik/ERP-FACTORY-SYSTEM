import { describe, expect, it } from "vitest";
import {
  buildFreightStatementContinuity,
  type FreightStatementVoucher,
} from "../server/services/intercompany/read-freight-statement/freightStatementContinuity";

function line(
  id: number,
  debit: string,
  credit: string,
  origin: FreightStatementVoucher["origin"],
): FreightStatementVoucher {
  return {
    id,
    debit,
    credit,
    origin,
    date: "2026-12-08",
    number: "JV-" + id,
    type: "Journal",
    narration: "Original text " + id,
    description: null,
  };
}

const original = [
  line(12, "0", "54000.00", "original"),
  line(13, "476.80", "0", "original"),
];
const bridge = line(18168, "0", "53523.20", "properties");
const revision = line(18170, "0", "200.00", "properties");
const base = {
  opening: "0.00",
  transferred: "-53523.20",
  current: "-53723.20",
  bridgeId: bridge.id,
  oldRows: original,
  newRows: [bridge, revision],
};
describe("Properties freight statement continuity", () => {
  it("retains original rows and shows the new freight delta without duplicating the bridge", () => {
    const result = buildFreightStatementContinuity(base);
    expect(result.closing).toBe("-53723.20");
    expect(result.rows.map((r) => [r.id, r.narration, r.balance])).toEqual([
      [12, "Original text 12", "-54000.00"],
      [13, "Original text 13", "-53523.20"],
      [18170, "Original text 18170", "-53723.20"],
    ]);
  });
  it("rejects changed history, missing bridge and mismatch with the actual ledger", () => {
    expect(() =>
      buildFreightStatementContinuity({ ...base, oldRows: [original[0]] }),
    ).toThrow("Original freight balance");
    expect(() =>
      buildFreightStatementContinuity({ ...base, newRows: [revision] }),
    ).toThrow("handover journal");
    expect(() =>
      buildFreightStatementContinuity({ ...base, current: "-50000.00" }),
    ).toThrow("Properties ledger");
  });
  it("rejects duplicated voucher identities and incorrectly scoped rows", () => {
    expect(() => buildFreightStatementContinuity({ ...base, newRows: [...base.newRows, { ...revision, id: original[0].id }] })).toThrow("voucher identities");
    expect(() => buildFreightStatementContinuity({ ...base, oldRows: [{ ...original[0], origin: "properties" }, original[1]] })).toThrow("voucher identities");
  });
  it("includes a signed original opening and allows a proven zero transfer with no journal", () => {
    expect(
      buildFreightStatementContinuity({
        opening: "100.00",
        transferred: "0.00",
        current: "0.00",
        bridgeId: null,
        oldRows: [line(1, "0", "100", "original")],
        newRows: [],
      }).rows[0].balance,
    ).toBe("0.00");
  });
});
