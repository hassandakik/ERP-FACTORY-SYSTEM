import { describe, expect, it } from "vitest";
import {
  bookedLinkedLocalCharges,
  linkedPoChargeRows,
  liveLinkedLocalCharges,
} from "../server/services/intercompany/linked-offload-read-model/linkedOffloadChargeDisplay";
import { defined } from "@shared/defined";

const po = {
  freight: "9230.71",
  documentCharges: "70.00",
  surcharge: null,
  fumigation: null,
  discount: null,
  otherCharges: null,
};
const label = "CAAU7846387";
const evidence = [
  { kind: "duties", amount: "8500.00", description: "Duties" },
  { kind: "transport", amount: "11500.00", description: "Transport fees" },
];
const entries = [
  {
    id: 1,
    code: "DUTIES",
    narration: "Duties for " + label,
    debit: "8500",
    credit: "0",
  },
  {
    id: 2,
    code: "TRANSPORT",
    narration: "Transport fees for " + label,
    debit: "11500",
    credit: "0",
  },
  { id: 3, code: "CREDIT", narration: null, debit: "0", credit: "20000" },
];

describe("linked offload charges", () => {
  it("keeps import and live local charges separate and totals exact cents", () => {
    const imports = linkedPoChargeRows(po);
    expect(imports.map((row) => [row.chargeType, row.amount])).toEqual([
      ["Freight", "9230.71"],
      ["Document Charges", "70.00"],
    ]);
    const live = defined(
      liveLinkedLocalCharges(entries, bookedLinkedLocalCharges(evidence, "20000.00"), label, "20000.00"),
      "live"
    );
    expect(live?.duties.toFixed(2)).toBe("8500.00");
    expect(live?.transportFees.toFixed(2)).toBe("11500.00");
    const total = live.total.plus(imports[0].amount).plus(imports[1].amount);
    expect(total.toFixed(2)).toBe("29300.71");
    expect(total.dividedBy(647).toFixed(2)).toBe("45.29");
  });
  it("uses newer exact journal amounts and labels additional debits separately", () => {
    const amended = [
      ...entries.slice(0, 2),
      {
        id: 4,
        code: "ADDITIONAL_CHARGES",
        narration: "Forklift for " + label,
        debit: "250.00",
        credit: "0",
      },
      { ...entries[2], credit: "20250.00" },
    ];
    const live = liveLinkedLocalCharges(amended, null, label, "20250.00");
    expect(live?.local.at(-1)).toMatchObject({
      kind: "additional",
      chargeType: "Forklift",
      amount: "250.00",
    });
    expect(live?.total.toFixed(2)).toBe("20250.00");
  });
  it("supports exact GIT labels from the bound receipt and subtracts discounts", () => {
    const local = liveLinkedLocalCharges(
      entries.map((row) => ({ ...row, code: null })),
      bookedLinkedLocalCharges(evidence, "20000"),
      label,
      "20000"
    );
    expect(local?.duties.toFixed(2)).toBe("8500.00");
    expect(linkedPoChargeRows({ ...po, discount: "25" }).map((row) => row.amount)).toContain("-25.00");
  });
  it("rejects mismatched source totals rather than treating them as live", () => {
    expect(bookedLinkedLocalCharges(evidence, "1.00")).toBeNull();
    expect(liveLinkedLocalCharges(entries.slice(0, 2), null, label, "20000.00")).toBeNull();
    expect(liveLinkedLocalCharges(entries, null, label, "19000.00")).toBeNull();
  });
});
