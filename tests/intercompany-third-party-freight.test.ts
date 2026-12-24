import { describe, expect, it } from "vitest";
import { confirmSharedCharge, reviseSharedCharge } from "../server/services/intercompany/sharedChargeSync";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";

describe("third-party freight for open Properties imports", () => {
  it("credits the selected source liability, not the goods supplier, and mirrors the entire landed cost", () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const a = await w.trade("A");
      const b = await w.trade("B");
      await a.audit({ technicalProfitNetting: true });
      await b.audit({ technicalProfitNetting: true });
      const c = await w.trade("C");
      const d = await w.trade("D");
      await c.audit({ technicalProfitNetting: true });
      await d.audit({ technicalProfitNetting: true });
      const creditor = w.accounts.sourceChargeAccrualAccountId;
      const [{ last }] = await w.q<{ last: number }>("SELECT COALESCE(MAX(id), 0)::int AS last FROM vouchers");
      const input = {
        sourceCompanyId: w.sourceCompanyId,
        invoiceKey: "FREIGHT-" + w.tag,
        chargeType: "freight" as const,
        faceAmount: "36119.56",
        evidenceReference: "Verified carrier freight invoice",
        postingDate: "2026-06-10",
        reason: "Separate carrier freight",
        requestKey: "charge-" + w.tag,
        creditorAccountId: creditor,
        allocations: [a, b, c, d].map((t) => ({ tradeId: t.tradeId, expectedVersion: 1, amount: "9029.89" })),
      };
      await expect(
        confirmSharedCharge({ ...input, creditorAccountId: w.accounts.destinationPayableAccountId }, w.identity())
      ).rejects.toMatchObject({ code: "IC_CHARGE_CREDITOR_INVALID" });
      await expect(
        confirmSharedCharge({ ...input, creditorAccountId: w.accounts.sourcePurchaseAccountId }, w.identity())
      ).rejects.toMatchObject({ code: "IC_CHARGE_CREDITOR_INVALID" });
      const result = await confirmSharedCharge(input, w.identity());
      const [amounts] = await w.q<{ creditor: string; supplier: string; receivable: string; destination: string }>(
        `SELECT
           COALESCE(SUM(e.credit_amount) FILTER (WHERE v.company_id=$1 AND e.ledger_account_id=$3),0)::numeric(14,2)::text AS creditor,
           COALESCE(SUM(e.credit_amount) FILTER (WHERE v.company_id=$1 AND e.supplier_id IS NOT NULL),0)::numeric(14,2)::text AS supplier,
           COALESCE(SUM(e.debit_amount) FILTER (WHERE v.company_id=$1 AND e.ledger_account_id=$4),0)::numeric(14,2)::text AS receivable,
           COALESCE(SUM(e.credit_amount) FILTER (WHERE v.company_id=$5 AND e.supplier_id IS NOT NULL),0)::numeric(14,2)::text AS destination
         FROM vouchers v JOIN voucher_entries e ON e.voucher_id=v.id WHERE v.id>$2`,
        [w.sourceCompanyId, last, creditor, w.accounts.sourceReceivableAccountId, w.destinationCompanyId]
      );
      expect(amounts).toEqual({
        creditor: "36119.56",
        supplier: "0.00",
        receivable: "36119.56",
        destination: "36119.56",
      });
      expect(result.allocations.map((row) => row.landedCost)).toEqual(Array(4).fill("9129.89"));
      await expect(confirmSharedCharge(input, w.identity())).rejects.toMatchObject({ code: "IC_CHARGE_DUPLICATE" });
      // A redistribution must use the same carrier; it must not move value into the supplier account.
      await reviseSharedCharge(
        {
          invoiceId: result.invoiceId,
          expectedInvoiceVersion: 1,
          postingDate: "2026-06-10",
          reason: "Correct allocation of same carrier invoice",
          requestKey: "reallocate-" + w.tag,
          allocations: [a, b, c, d].map((t, index) => ({
            tradeId: t.tradeId,
            expectedVersion: 2,
            amount: ["9000.00", "9059.78", "9029.89", "9029.89"][index],
          })),
        },
        w.identity()
      );
      const [net] = await w.q<{ carrier: string; supplier: string }>(
        `SELECT COALESCE(SUM(e.credit_amount-e.debit_amount) FILTER(WHERE e.ledger_account_id=$2),0)::numeric(14,2)::text carrier,
         COALESCE(SUM(e.credit_amount-e.debit_amount) FILTER(WHERE e.supplier_id IS NOT NULL),0)::numeric(14,2)::text supplier
         FROM vouchers v JOIN voucher_entries e ON e.voucher_id=v.id WHERE v.company_id=$1 AND v.id>$3`,
        [w.sourceCompanyId, creditor, last]
      );
      expect(net).toEqual({ carrier: "36119.56", supplier: "0.00" });
      await client.query("SET CONSTRAINTS ALL IMMEDIATE");
    }));
});
