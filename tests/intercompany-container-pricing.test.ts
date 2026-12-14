import { describe, expect, it } from "vitest";
import type { ParsedContainerPreview } from "../server/routes/import/poImportExcelParser";
import { createContainerImportPlan } from "../server/services/intercompany/container-trading-workbook/containerImportPlan";

const sample = (): ParsedContainerPreview => ({
  containerNumber: "MSCU-001",
  supplierCode: "EUROGULF",
  itemsCount: 2,
  posCount: 2,
  itemsTotal: 10000,
  charges: { freight: 400, surcharge: 100, fumigation: 0, documentCharges: 0, discount: 50 },
  chargesTotal: 450,
  grandTotal: 10450,
  pos: ["EURO-100", "EURO-101"],
  items: [
    {
      rowNum: 2,
      poNumber: "EURO-100",
      containerNumber: "MSCU-001",
      supplierCode: "EUROGULF",
      barcode: "A",
      stockItemId: 11,
      itemName: "Grade A",
      quantity: 20,
      rate: 200,
      lineTotal: 4000,
      currency: "USD",
      currencyExplicit: true,
      freight: 0,
      surcharge: 0,
      fumigation: 0,
      discount: 0,
      documentCharges: 0,
    },
    {
      rowNum: 3,
      poNumber: "EURO-101",
      containerNumber: "MSCU-001",
      supplierCode: "EUROGULF",
      barcode: "B",
      stockItemId: 12,
      itemName: "Grade B",
      quantity: 30,
      rate: 200,
      lineTotal: 6000,
      currency: "USD",
      currencyExplicit: true,
      freight: 0,
      surcharge: 0,
      fumigation: 0,
      discount: 0,
      documentCharges: 0,
    },
  ],
});

describe("intercompany Phase 2 landed cost and preserved supplier PO groups", () => {
  it("preserves full original Eurogulf PO amounts even when legacy confirmation is false", () => {
    const plan = createContainerImportPlan(sample(), {
      containerNumber: "MSCU-001",
      relationshipId: 5,
      chargesConfirmed: false,
    });
    expect(plan.sourcePos.map((po) => po.originalPoNumber)).toEqual(["EURO-100", "EURO-101"]);
    expect(plan.landedTotal).toBe("10450.00");
    expect(plan.charges.freight).toBe("400.00");
    expect(plan.chargesConfirmed).toBe(true);
    expect(plan.sourcePos.map((po) => po.grandTotal)).toEqual(["4180.00", "6270.00"]);
  });

  it("allocates confirmed freight and discount exactly, preserving zero markup", () => {
    const plan = createContainerImportPlan(sample(), {
      containerNumber: "MSCU-001",
      relationshipId: 5,
      chargesConfirmed: true,
      chargeEvidenceReference: "EUROGULF-FREIGHT-INV-2026",
    });
    expect(plan.landedTotal).toBe("10450.00");
    expect(plan.chargesNet).toBe("450.00");
    expect(plan.sourcePos.map((po) => po.grandTotal)).toEqual(["4180.00", "6270.00"]);
    expect(plan.sourcePos.map((po) => po.freight)).toEqual(["160.00", "240.00"]);
    expect(plan.sourcePos.map((po) => po.discount)).toEqual(["20.00", "30.00"]);
    for (const po of plan.sourcePos) {
      expect(po.supplierCredit).toBe(po.grandTotal);
      expect(po.chargeAccrualCredit).toBe("0.00");
    }
  });

  it("does not require an extra checkbox or invoice reference to include supplied PO charges", () => {
    const plan = createContainerImportPlan(sample(), {
      containerNumber: "MSCU-001",
      relationshipId: 2,
      chargesConfirmed: false,
    });
    expect(plan.landedTotal).toBe("10450.00");
    expect(plan.chargesNet).toBe("450.00");
    expect(plan.chargeEvidenceReference).toBeNull();
  });

  it("rejects price tampering and non-USD invoices before any transaction", () => {
    const wrong = sample();
    wrong.items[0].lineTotal = 5000;
    expect(() =>
      createContainerImportPlan(wrong, {
        containerNumber: "MSCU-001",
        relationshipId: 2,
        chargesConfirmed: false,
      })
    ).toThrow(/invalid quantity|extended price/i);
    const fx = sample();
    fx.items[0].currency = "ZMW";
    expect(() =>
      createContainerImportPlan(fx, {
        containerNumber: "MSCU-001",
        relationshipId: 2,
        chargesConfirmed: false,
      })
    ).toThrow(/USD invoices only/);
  });

  it("rejects unselected destinations, negative charges and invalid source totals", () => {
    expect(() =>
      createContainerImportPlan(sample(), {
        containerNumber: "MSCU-001",
        relationshipId: 0,
        chargesConfirmed: false,
      })
    ).toThrow(/destination/);
    const bad = sample();
    bad.charges.freight = -1;
    expect(() =>
      createContainerImportPlan(bad, {
        containerNumber: "MSCU-001",
        relationshipId: 2,
        chargesConfirmed: false,
      })
    ).toThrow(/Freight/);
    const totals = sample();
    totals.itemsTotal = 10001;
    expect(() =>
      createContainerImportPlan(totals, {
        containerNumber: "MSCU-001",
        relationshipId: 2,
        chargesConfirmed: false,
      })
    ).toThrow(/reconcile/);
  });
});

describe("Excel unit-rate precision", () => {
  const selection = { containerNumber: "MSCU-001", relationshipId: 5, chargesConfirmed: true };
  const priced = (rate: number) => {
    const workbook = sample();
    workbook.items[0] = { ...workbook.items[0], quantity: 2, rate, lineTotal: 90.4 };
    workbook.itemsTotal = 6090.4;
    workbook.grandTotal = 6540.4;
    return workbook;
  };
  it("normalizes binary Excel noise without changing price, invoice amount or charges", () => {
    const plan = createContainerImportPlan(priced(45.199999999999996), selection);
    expect(plan.lines[0]).toMatchObject({ rate: "45.20", quantity: "2.000", lineTotal: "90.40" });
    expect(plan.landedTotal).toBe("6540.40");
  });
  it.each([45.201, 45.199999999, -0.000000000000001, Infinity])(
    "rejects material precision, negative or invalid rates (%s)",
    (rate) => {
      expect(() => createContainerImportPlan(priced(rate), selection)).toThrow(
        /invalid quantity, rate or extended price/
      );
    }
  );
  it("still rejects a one-cent line discrepancy", () => {
    const workbook = priced(45.199999999999996);
    workbook.items[0].lineTotal = 90.41;
    expect(() => createContainerImportPlan(workbook, selection)).toThrow(/extended price/);
  });
});
