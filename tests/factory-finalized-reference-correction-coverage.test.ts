import { describe, expect, it } from "vitest";
import { loadingWithBales } from "./helpers/dispatchFlowFixture";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("finalized container REF corrections", () => {
  it("adds and removes an exact REF, updates stock and invoice balance, and refreshes the export snapshot", async () =>
    withFactoryWorld(async (w) => {
      const { orderId, customerId, bales } = await loadingWithBales(w, ["10.00", "12.00"]);
      const invoice = `${w.tag}-INV`;
      await w.q("UPDATE factory_bales SET status = 'SOLD' WHERE id = ANY($1::int[])", [bales.map((b) => b.baleId)]);
      await w.q(
        `UPDATE customer_orders SET status='FINALIZED', previous_status='LOADING',
        invoice_number=$2, container_number=$3, finalized_at=NOW(), subtotal_bales=22,
        grand_total=22, total_qty_bales=2 WHERE id=$1`,
        [orderId, invoice, w.tag]
      );
      await w.q(
        `INSERT INTO customer_order_lines
        (order_id, article_code, bale_name, qty, weight_per_bale, total_weight, price_per_bale, total_price, pricing_mode)
        VALUES ($1,'ART-A','Mixed Rags',2,25,50,11,22,'per_bale')`,
        [orderId]
      );
      await w.q(
        `INSERT INTO customer_balances
        (company_id, customer_id, transaction_date, transaction_type, reference_type, reference_id, debit_amount, credit_amount, balance)
        VALUES ($1,$2,'2026-06-01','SALE','INVOICE',$3,22,0,22)`,
        [w.companyId, customerId, orderId]
      );
      const ref = `${w.tag}-EXTRA`;
      const baleId = await w.one(
        `INSERT INTO factory_bales
        (company_id,bale_code,reference_number,article_code,product_name,weight_kg,cost_per_kg,total_cost,status,erp_location_id)
        VALUES ($1,$2,$2,'ART-A','Mixed Rags',30,0.20,6,'IN_STOCK',$3) RETURNING id`,
        [w.companyId, ref, w.locationId]
      );

      const apply = (action: "add" | "remove", expectedTotal: string, expectedQty: number) =>
        w.agent.post("/api/factory/finalized-sale-returns/apply").send({
          orderId,
          expectedTotal,
          reason: "Correct physical container loading",
          confirmReturn: true,
          referenceCorrection: {
            action,
            reference: ref,
            expectedQty,
            ...(action === "add" ? { unitPrice: "11.00" } : {}),
          },
        });

      const check = async (quantity: number, weight: number, total: number, stock: string) => {
        const [order] = await w.q("SELECT * FROM customer_orders WHERE id=$1", [orderId]);
        expect(order.status).toBe("FINALIZED");
        expect(order.invoice_number).toBe(invoice);
        expect(Number(order.total_qty_bales)).toBe(quantity);
        expect(Number(order.grand_total)).toBe(total);
        const [line] = await w.q("SELECT * FROM customer_order_lines WHERE order_id=$1", [orderId]);
        expect(Number(line.qty)).toBe(quantity);
        expect(Number(line.total_weight)).toBe(weight);
        expect(Number(line.total_price)).toBe(total);
        const [balance] = await w.q(
          "SELECT * FROM customer_balances WHERE reference_type='INVOICE' AND reference_id=$1 AND company_id=$2",
          [orderId, w.companyId]
        );
        expect(Number(balance.balance)).toBe(total);
        expect(Number(balance.debit_amount)).toBe(total);
        const [bale] = await w.q("SELECT status FROM factory_bales WHERE id=$1", [baleId]);
        expect(bale.status).toBe(stock);
        const [snapshot] = await w.q<{ snapshot: { totalQtyBales?: unknown; grandTotal?: unknown } }>(
          "SELECT snapshot FROM factory_invoice_document_snapshots WHERE order_id=$1",
          [orderId]
        );
        expect(snapshot.snapshot.totalQtyBales).toBe(quantity);
        expect(snapshot.snapshot.grandTotal).toBe(total);
      };

      const added = await apply("add", "22.00", 2);
      expect(added.status, JSON.stringify(added.body)).toBe(200);
      await check(3, 80, 33, "SOLD");
      expect((await apply("add", "33.00", 3)).status).toBe(409);
      expect((await apply("remove", "22.00", 2)).status).toBe(409);
      await check(3, 80, 33, "SOLD");

      const removed = await apply("remove", "33.00", 3);
      expect(removed.status, JSON.stringify(removed.body)).toBe(200);
      await check(2, 50, 22, "IN_STOCK");
      await w.q(
        "UPDATE customer_balances SET balance=20 WHERE reference_id=$1 AND reference_type='INVOICE' AND company_id=$2",
        [orderId, w.companyId]
      );
      expect((await apply("add", "22.00", 2)).status).toBe(409);
      const [unchanged] = await w.q("SELECT status FROM factory_bales WHERE id=$1", [baleId]);
      expect(unchanged.status).toBe("IN_STOCK");
    }));
});
