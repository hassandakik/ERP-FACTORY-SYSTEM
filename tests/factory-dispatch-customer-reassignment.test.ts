import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { addCharge, closedTrip, closeBooks, financialPreview, finalizeTrip, ledger, loadingWithBales, postedTrip } from "./helpers/dispatchFlowFixture";

const change = (w: FactoryWorld, orderId: number, customerId: number) =>
  w.agent.patch(`/api/factory/customer-orders/${orderId}/change-customer`).send({ customerId });

const newCustomer = (w: FactoryWorld) => w.one(
  "INSERT INTO customers (company_id,code,legal_name) VALUES ($1,$2,'Replacement Customer') RETURNING id",
  [w.companyId, w.tag + "NEW"]
);

const balance = async (w: FactoryWorld, customerId: number) => Number((await w.q(
  `SELECT COALESCE(SUM(e.debit_amount-e.credit_amount),0)::text AS amount
     FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id
    WHERE v.company_id=$1 AND e.customer_id=$2 AND v.deleted_at IS NULL
      AND COALESCE(v.optional,false)=false`,
  [w.companyId, customerId]
))[0].amount);

const physical = (w: FactoryWorld, orderId: number) => Promise.all([
  w.q("SELECT * FROM factory_loading_dispatches WHERE order_id=$1 ORDER BY id", [orderId]),
  w.q("SELECT * FROM factory_loading_dispatch_scans WHERE order_id=$1 ORDER BY id", [orderId]),
  w.q("SELECT * FROM factory_loading_dispatch_closure_history WHERE order_id=$1 ORDER BY id", [orderId]),
  w.q("SELECT * FROM customer_order_bales WHERE order_id=$1 ORDER BY id", [orderId]),
  w.q("SELECT * FROM factory_bales WHERE company_id=$1 ORDER BY id", [w.companyId]),
]);

describe("change customer on financially posted closed dispatches", () => {
  it("reposts two trucks and charges to the new customer without changing physical evidence or net charge accounts", () =>
    withFactoryWorld(async w => {
      const {orderId, customerId, bales} = await loadingWithBales(w, ["100.00", "50.00"]);
      const target = await newCustomer(w);
      const first = await closedTrip(w, orderId, [bales[0].reference]);
      const freight = await ledger(w, "FREIGHT", "Income");
      const discount = await ledger(w, "DISCOUNT", "Expense");
      const expense = await ledger(w, "HAUL", "Expense");
      const payable = await ledger(w, "PAYABLE", "Liability");
      for (const charge of [
        {name:"Freight", kind:"BILLABLE", amount:"20.00", ledgerAccountId:freight},
        {name:"Discount", kind:"DISCOUNT", amount:"5.00", ledgerAccountId:discount},
        {name:"Haulage", kind:"INTERNAL", amount:"12.50", ledgerAccountId:expense, offsetLedgerAccountId:payable},
      ]) {
        expect((await addCharge(w, orderId, first, charge)).status).toBe(201);
      }
      const preview = await financialPreview(w, orderId, first);
      const posted = await finalizeTrip(w, orderId, first, {
        confirm:true, sourceFingerprint:preview.source!.sourceFingerprint, chargeFingerprint:preview.chargeFingerprint,
      });
      expect(posted.status, posted.text).toBe(200);
      await postedTrip(w, orderId, [bales[1].reference]);
      const beforePhysical = await physical(w, orderId);
      const nonCustomerLedger = () => w.q(
        `SELECT e.ledger_account_id, SUM(e.debit_amount-e.credit_amount)::text AS net
           FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id
          WHERE v.company_id=$1 AND v.deleted_at IS NULL AND e.customer_id IS NULL
          GROUP BY e.ledger_account_id ORDER BY e.ledger_account_id`, [w.companyId]
      );
      const beforeLedger = await nonCustomerLedger();
      expect(await balance(w, customerId)).toBe(165);
      const result = await change(w, orderId, target);
      expect(result.status, result.text).toBe(200);
      expect(result.body.customerId).toBe(target);
      expect(await balance(w, customerId)).toBe(0);
      expect(await balance(w, target)).toBe(165);
      expect(await physical(w, orderId)).toEqual(beforePhysical);
      expect(await nonCustomerLedger()).toEqual(beforeLedger);
      const histories = () => w.q(
        "SELECT * FROM factory_dispatch_trip_postings WHERE order_id=$1 ORDER BY id", [orderId]
      );
      const history = await histories();
      expect(history.filter(r => r.kind === "POST")).toHaveLength(4);
      expect(history.filter(r => r.kind === "REVERSAL")).toHaveLength(2);
      const financial = await w.q(
        "SELECT status,posting_revision,customer_total::text AS total FROM factory_dispatch_trip_financials WHERE order_id=$1 ORDER BY dispatch_id",
        [orderId]
      );
      expect(financial).toEqual([
        {status:"POSTED",posting_revision:2,total:"115.00"},
        {status:"POSTED",posting_revision:2,total:"50.00"},
      ]);
      expect((await change(w, orderId, target)).status).toBe(200);
      expect(await histories()).toEqual(history);
    }));

  it("rolls back the customer and journal when a posted trip is in a closed accounting period", () =>
    withFactoryWorld(async w => {
      const {orderId, customerId, bales} = await loadingWithBales(w, ["40.00"]);
      const target = await newCustomer(w);
      await postedTrip(w, orderId, [bales[0].reference]);
      const before = await w.q("SELECT * FROM factory_dispatch_trip_postings WHERE order_id=$1 ORDER BY id", [orderId]);
      await closeBooks(w, "2100-12-31");
      const response = await change(w, orderId, target);
      expect(response.status, response.text).toBe(409);
      expect(response.body.code).toBe("ACCOUNTING_PERIOD_CLOSED");
      expect((await w.q("SELECT customer_id FROM customer_orders WHERE id=$1", [orderId]))[0].customer_id).toBe(customerId);
      expect(await w.q("SELECT * FROM factory_dispatch_trip_postings WHERE order_id=$1 ORDER BY id", [orderId])).toEqual(before);
      expect(await balance(w, customerId)).toBe(40);
      expect(await balance(w, target)).toBe(0);
    }));
});
