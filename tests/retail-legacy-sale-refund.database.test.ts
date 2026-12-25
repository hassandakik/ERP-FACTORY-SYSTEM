/**
 * Refunding a Retail sale made before payments were recorded: its total becomes
 * one cash payment first, and refunds are then limited to that amount.
 */
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { refundRetailPaymentsTx } from "../server/services/retail/retail-financial/refundRetailPaymentsTx";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld, type ReportWorld } from "./helpers/reportCaseWorld";

const legacySale = (w: ReportWorld, total: number) =>
  rowInserter(w.one)("retail_pos_sales", {
    company_id: w.companyId,
    location_id: w.locationId,
    total_amount: total,
    created_by: w.userId,
    idempotency_key: `${w.tag}-legacy-sale`,
  });

const refund = (w: ReportWorld, saleId: number, refundAmount: string, key: string) =>
  db.transaction((tx) =>
    refundRetailPaymentsTx(tx, {
      companyId: w.companyId,
      saleId,
      locationId: w.locationId,
      refundAmount,
      idempotencyKey: `${w.tag}-${key}`,
      userId: w.userId,
    })
  );

const payments = (w: ReportWorld, saleId: number) =>
  w.q(
    `SELECT payment_type, method, amount::float AS amount, reference, ledger_account_id IS NOT NULL AS has_cash_account
     FROM retail_pos_payments WHERE sale_id = $1 ORDER BY id`,
    [saleId]
  );

describe("refunding a Retail sale that has no recorded payment", () => {
  it("records the sale total once as cash and never refunds more than it", () =>
    withReportWorld(async (w) => {
      const sale = await legacySale(w, 50);
      await expect(refund(w, sale, "60", "too-much")).rejects.toThrow(
        "Original Retail sale does not have enough paid value to refund"
      );
      expect(await payments(w, sale)).toEqual([]);

      const first = await refund(w, sale, "20", "first");
      expect(first).toMatchObject([{ method: "cash" }]);
      const paid = {
        payment_type: "payment",
        method: "cash",
        amount: 50,
        reference: "Legacy Retail sale payment",
        has_cash_account: true,
      };
      const refunded = { ...paid, payment_type: "refund", amount: 20, reference: expect.stringMatching(/^Refund for/) };
      expect(await payments(w, sale)).toEqual([paid, refunded]);

      await expect(refund(w, sale, "31", "rest-and-more")).rejects.toThrow(
        "Refund exceeds the remaining paid amount by 1.00"
      );
      await refund(w, sale, "30", "rest");
      expect(await payments(w, sale)).toEqual([paid, refunded, { ...refunded, amount: 30 }]);
    }));

  it("refuses a sale the company does not have", () =>
    withReportWorld(async (w) => {
      await expect(refund(w, 2147483647, "1", "missing")).rejects.toThrow("Retail sale not found");
    }));
});
