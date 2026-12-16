import { describe, expect, it } from "vitest";
import { linkedReceiptStockEvidence } from "../intercompany/linkedReceiptStockEvidence";
import { normalizeInventoryReportDay, receiptShortageEffect, saleShortageEffect } from "./inventoryReconciliationMath";
import { verifiedReceiptShortageEffect, type ReceiptRow } from "./inventoryReconciliationReceipts";
import { sumMoney } from "../../lib/money";
import { defined } from "@shared/defined";

describe("ERP read-only inventory reconciliation", () => {
  it("keeps the already counted sale cost and receipt inventory effect separate", () => {
    const sale = saleShortageEffect(
      { quantity: "-1", totalValue: "-96.76" },
      { quantity: "-2", totalValue: "-193.52" },
      "1",
      "96.76"
    );
    const receipt = receiptShortageEffect(
      { quantity: "-1", totalValue: "-105.24" },
      { quantity: "3", totalValue: "318.11" },
      "424.15"
    );
    expect(sale).toBe("96.76");
    expect(receipt).toBe("-106.04");
    expect(sumMoney([defined(sale, "sale"), defined(receipt, "receipt")]).toFixed(2)).toBe("-9.28");
  });

  it("shows only the part of a mixed sale not already reflected in counted stock", () => {
    expect(
      saleShortageEffect({ quantity: "1", totalValue: "20" }, { quantity: "-1", totalValue: "-21" }, "2", "41")
    ).toBe("21.00");
    expect(
      saleShortageEffect({ quantity: "2", totalValue: "40" }, { quantity: "1", totalValue: "20" }, "1", "20")
    ).toBeNull();
    expect(
      saleShortageEffect({ quantity: "-1", totalValue: "-20" }, { quantity: "-3", totalValue: "-60" }, "1", "20")
    ).toBeNull();
    expect(
      saleShortageEffect({ quantity: "-1", totalValue: "-20" }, { quantity: "-2", totalValue: "-60" }, "1", "20")
    ).toBeNull();
  });

  it("binds a receipt to exact posted item, gross cost, company, and verified stock image", () => {
    const evidence = linkedReceiptStockEvidence({
      companyId: 1,
      receiptId: 71,
      locationId: 135,
      stockItemId: 2,
      movementId: 724,
      receivedQuantity: "4.000",
      receivedValue: "423.35",
      settlement: { grossValue: "424.15", cogsVariance: "0.80" },
      image: {
        existedBefore: true,
        before: { quantity: "-1.000", totalValue: "-105.24", costMemory: "105.2400000" },
        after: { quantity: "3.000", totalValue: "318.11", costMemory: "106.0366667" },
      },
    });
    const row: ReceiptRow = {
      receipt_id: "71",
      trade_id: 8,
      location_id: 135,
      item_id: 2,
      location: "Hadi 2",
      code: "T1",
      name: "Pant",
      reference: "Container 1",
      movement_id: "724",
      quantity: "4.000",
      gross: "424.15",
      evidence,
    };
    expect(verifiedReceiptShortageEffect(1, row)).toBe("-106.04");
    expect(verifiedReceiptShortageEffect(19, row)).toBeNull();
    expect(verifiedReceiptShortageEffect(1, { ...row, movement_id: "725" })).toBeNull();
    expect(verifiedReceiptShortageEffect(1, { ...row, gross: "424.16" })).toBeNull();
    expect(verifiedReceiptShortageEffect(1, { ...row, evidence: { ...evidence, digest: "bad" } })).toBeNull();
    expect(
      verifiedReceiptShortageEffect(1, {
        ...row,
        evidence: { ...evidence, after: { ...evidence.after, totalValue: "318.12" } },
      })
    ).toBeNull();
  });

  it("only accepts one real, non-future business day", () => {
    const today = "2026-12-09";
    expect(normalizeInventoryReportDay(undefined, today)).toBe(today);
    expect(normalizeInventoryReportDay("2026-12-08", today)).toBe("2026-12-08");
    for (const invalid of ["2026-11-31", "2026-12-10", "", ["2026-12-09"], "2026-12-09'"])
      expect(normalizeInventoryReportDay(invalid, today)).toBeNull();
  });
});
