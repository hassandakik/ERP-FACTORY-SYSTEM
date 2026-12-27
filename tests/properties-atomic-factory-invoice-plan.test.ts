import { describe, expect, it } from "vitest";
import {
  planAtomicFactoryInvoice,
  validateVerifiedFactoryPostingDate,
} from "../server/routes/import/atomicFactoryInvoicePlan";
import type { VerifiedFactoryImportManifest } from "../server/services/import/verifiedFactoryImportManifest";
const m: VerifiedFactoryImportManifest = {
  version: 1,
  lines: [
    { articleCode: "A", stockItemId: 1, quantity: 2, rate: "3.50", lineTotal: "7.00" },
    { articleCode: "B", stockItemId: 2, quantity: 1, rate: "8.00", lineTotal: "8.00" },
  ],
  goodsTotal: "15.00",
  chargesTotal: "3.00",
  invoiceTotal: "18.00",
  charges: { freight: "4.00", surcharge: "0.00", fumigation: "0.00", documentCharges: "0.00", discount: "1.00" },
};
describe("atomic verified Factory invoice planning", () => {
  it("reconciles original amounts and signed charges without floats", () => {
    expect(planAtomicFactoryInvoice(m)).toEqual({
      goodsTotal: "15.00",
      chargesTotal: "3.00",
      invoiceTotal: "18.00",
      chargeRows: [
        { chargeType: "Freight", amount: "4.00" },
        { chargeType: "Discount", amount: "-1.00" },
      ],
    });
    expect(
      planAtomicFactoryInvoice({
        ...m,
        chargesTotal: "-1.00",
        invoiceTotal: "14.00",
        charges: { ...m.charges, freight: "0.00" },
      }).chargesTotal
    ).toBe("-1.00");
  });
  it("rejects partial, duplicate or non-cent evidence", () => {
    expect(() => planAtomicFactoryInvoice({ ...m, lines: m.lines.slice(1) })).toThrow();
    expect(() => planAtomicFactoryInvoice({ ...m, lines: [m.lines[0], { ...m.lines[1], stockItemId: 1 }] })).toThrow();
    expect(() =>
      planAtomicFactoryInvoice({ ...m, lines: [m.lines[0], { ...m.lines[1], articleCode: "A" }] })
    ).toThrow();
    expect(() => planAtomicFactoryInvoice({ ...m, lines: [{ ...m.lines[0], rate: "3.51" }, m.lines[1]] })).toThrow();
    expect(() => planAtomicFactoryInvoice({ ...m, invoiceTotal: "18.001" })).toThrow();
    expect(() => planAtomicFactoryInvoice({ ...m, chargesTotal: "2.99" })).toThrow();
    expect(() => planAtomicFactoryInvoice({ ...m, invoiceTotal: "17.99" })).toThrow();
  });
  it("rejects invalid or backdated posting dates", () => {
    expect(validateVerifiedFactoryPostingDate("2026-12-07", "2026-12-07")).toBe("2026-12-07");
    expect(() => validateVerifiedFactoryPostingDate("2026-12-06", "2026-12-07")).toThrow();
    expect(() => validateVerifiedFactoryPostingDate("2026-02-30", "2026-01-01")).toThrow();
    expect(() => validateVerifiedFactoryPostingDate("2026-12-7", "2026-01-01")).toThrow();
  });
});
