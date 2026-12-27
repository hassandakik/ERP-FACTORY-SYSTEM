/**
 * Real PostgreSQL behaviour of dated purchase-price corrections for PO lines of
 * closed-period containers, including supplier-returned and sold quantities.
 * Everything runs inside one rolled-back transaction; no production database.
 */
import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "../server/db";
import { closeBooks, ledger } from "./helpers/dispatchFlowFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { postErpVoucherTx } from "../server/services/accounting/erp-voucher-posting/erpVoucherPosting";
import { correctClosedContainerLineTx } from "../server/services/containers/closedContainerLineCorrection";
import { correctClosedOffloadCostTx } from "../server/services/containers/closedOffloadCostCorrection";
import { readErpNetPositionReconciliation } from "../server/services/stats/erpNetPositionReconciliation";
import { companyStockValuationAsOf } from "../server/services/inventory/stock-valuation/stockValuation";
import { defined } from "@shared/defined";

async function containerWorld(w: FactoryWorld) {
  await w.q("UPDATE companies SET company_type='erp' WHERE id=$1", [w.companyId]);
  const purchases = await w.one(
    "INSERT INTO ledger_accounts(company_id,code,name,account_type,opening_balance,opening_balance_side,active) VALUES($1,'PURCHASES','Purchases','Expense',0,'Dr',true) RETURNING id",
    [w.companyId]
  );
  const cash = await ledger(w, "CCASH", "Cash"),
    dutyExpense = await ledger(w, "CDUTY", "Expense");
  const sup = await w.one(
    "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2::varchar,'Test supplier',$2::varchar||'@example.test') RETURNING id",
    [w.companyId, w.tag + "SUP"]
  );
  const item = await w.one(
    "INSERT INTO stock_items(company_id,code,name,uom) VALUES($1,$2,'Cost SKU','PCS') RETURNING id",
    [w.companyId, w.tag + "COST"]
  );
  const cn = w.tag + "CNT";
  const container = await w.one(
    "INSERT INTO containers(company_id,container_number,supplier_id,status,import_date,offload_date,items_total,charges_total,grand_total) VALUES($1,$2,$3,'OFFLOADED','2026-01-01','2026-01-15',600,0,600) RETURNING id",
    [w.companyId, cn, sup]
  );
  const voucher = await db.transaction((tx) =>
    postErpVoucherTx(tx, {
      companyId: w.companyId,
      voucherType: "Purchase",
      voucherDate: "2026-01-01",
      currency: "USD",
      lines: [
        { ledgerAccountId: purchases, debit: "600" },
        { supplierId: sup, credit: "600" },
      ],
      source: { type: "purchase-order", id: w.companyId + ":" + cn },
      actor: { userId: w.userId, username: w.username },
    })
  );
  const po = await w.one(
    "INSERT INTO purchase_orders(company_id,po_number,container_id,supplier_id,voucher_id,items_total,status) VALUES($1,$2,$3,$4,$5,600,'Received') RETURNING id",
    [w.companyId, w.tag + "PO", container, sup, voucher.voucher.id]
  );
  const line = await w.one(
    "INSERT INTO po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total) VALUES($1,$2,'Cost SKU',10,60,600) RETURNING id",
    [po, item]
  );
  const offload = await w.one(
    "INSERT INTO container_offloads(container_id,location_id,total_bales,additional_cost_per_bale,duties,total_charges,offloaded_at,optional) VALUES($1,$2,10,10,100,100,'2026-01-15',false) RETURNING id",
    [container, w.locationId]
  );
  const offloadItem = await w.one(
    "INSERT INTO container_offload_items(offload_id,stock_item_id,quantity,rate,total_value,value_moved,cogs_variance) VALUES($1,$2,10,70,700,700,0) RETURNING id",
    [offload, item]
  );
  // 2 returned to the supplier, 4 sold, 4 still on hand.
  const batch = await w.one(
    "INSERT INTO erp_supplier_return_batches(company_id,request_key,return_date,total_quantity,supplier_credit_usd,inventory_reduction_usd) VALUES($1,$2,'2026-01-20',2,120,140) RETURNING id",
    [w.companyId, w.tag + "RET"]
  );
  await w.q(
    `INSERT INTO erp_supplier_return_lines(batch_id,company_id,supplier_id,container_id,offload_id,offload_item_id,stock_item_id,location_id,article_code,item_name,quantity,source_purchase_rate,supplier_credit_usd,inventory_reduction_usd)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,'A','Cost SKU',2,60,120,140)`,
    [batch, w.companyId, sup, container, offload, offloadItem, item, w.locationId]
  );
  await w.q(
    "INSERT INTO inventory(company_id,location_id,stock_item_id,quantity,average_rate,total_value) VALUES($1,$2,$3,4,70,280)",
    [w.companyId, w.locationId, item]
  );
  const charge = await db.transaction((tx) =>
    postErpVoucherTx(tx, {
      companyId: w.companyId,
      voucherNumber: "DUTY-" + cn + "-1",
      voucherType: "Payment",
      voucherDate: "2026-01-15",
      currency: "USD",
      lines: [
        { ledgerAccountId: dutyExpense, debit: "100" },
        { ledgerAccountId: cash, credit: "100" },
      ],
      source: { type: "container-offload-charge", id: w.companyId + ":" + container + ":DUTY" },
      actor: { userId: w.userId, username: w.username },
    })
  );
  return {
    purchases,
    sup,
    item,
    container,
    po,
    line,
    offload,
    offloadItem,
    voucher: voucher.voucher.id,
    charge: charge.voucher.id,
    dutyExpense,
    cash,
  };
}

const supplierBalance = async (w: FactoryWorld, sup: number) =>
  Number(
    (
      await w.q(
        "SELECT COALESCE(sum(credit_amount-debit_amount),0)::text AS b FROM voucher_entries WHERE company_id=$1 AND supplier_id=$2",
        [w.companyId, sup]
      )
    )[0].b
  );
const accountBalance = async (w: FactoryWorld, account: number) =>
  Number(
    (
      await w.q(
        "SELECT COALESCE(sum(debit_amount-credit_amount),0)::text AS b FROM voucher_entries WHERE company_id=$1 AND ledger_account_id=$2",
        [w.companyId, account]
      )
    )[0].b
  );
const stockValue = async (w: FactoryWorld, item: number) =>
  Number((await w.q("SELECT total_value FROM inventory WHERE stock_item_id=$1", [item]))[0].total_value);

describe("closed container purchase line corrections", () => {
  it("moves the supplier payable by the kept share and splits it between on-hand and sold stock", async () => {
    await withFactoryWorld(async (w) => {
      const c = await containerWorld(w);
      await closeBooks(w, "2026-01-31");
      const snapshot = () =>
        Promise.all([
          w.q("SELECT * FROM purchase_orders WHERE id=$1", [c.po]),
          w.q("SELECT * FROM po_line_items WHERE id=$1", [c.line]),
          w.q("SELECT * FROM container_offload_items WHERE offload_id=$1", [c.offload]),
          w.q("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [c.voucher]),
        ]);
      const original = await snapshot();
      const valuation = await companyStockValuationAsOf(db, w.companyId, "2026-01-31");
      const actor = { role: "Admin", userId: w.userId, username: w.username };
      const correct = (newRate: string, expectedRevision: number, quantity = "4", role = "Admin") =>
        db.transaction((tx) =>
          correctClosedContainerLineTx(tx, {
            companyId: w.companyId,
            poLineId: c.line,
            newRate,
            expectedRevision,
            reason: "Supplier invoice price confirmed",
            actor: { ...actor, role },
            allocations: [{ stockItemId: c.item, locationId: w.locationId, quantity }],
          })
        );
      await expect(correct("65", 0, "4", "Accountant")).rejects.toMatchObject({ code: "MANAGEMENT_SOURCE_FORBIDDEN" });
      await expect(correct("65", 0, "9")).rejects.toThrow();
      expect(await stockValue(w, c.item)).toBe(280);
      const supplierBefore = await supplierBalance(w, c.sup);

      // +5 on 10 units = 50: 2 returned (10), 4 on hand (20), 4 sold (20).
      const up = (await correct("65", 0)) as Awaited<ReturnType<typeof correct>> & { voucherId: number; date: string };
      expect(up).toMatchObject({
        changed: true,
        revision: 1,
        delta: "50.00",
        supplierDelta: "40.00",
        returnedDelta: "10.00",
        stockDelta: "20.00",
        soldDelta: "20.00",
        periodic: true,
      });
      expect(await supplierBalance(w, c.sup)).toBe(supplierBefore + 40);
      expect(await accountBalance(w, c.purchases)).toBe(640);
      expect(await stockValue(w, c.item)).toBe(300);
      expect(await snapshot()).toEqual(original);
      expect((await companyStockValuationAsOf(db, w.companyId, "2026-01-31")).total).toBe(valuation.total);
      const [voucher] = await w.q<{ date: string; source_module: string }>(
        "SELECT voucher_date::text AS date,source_module FROM vouchers WHERE id=$1",
        [up.voucherId]
      );
      expect(voucher.date > "2026-01-31").toBe(true);
      expect(voucher.source_module).toBe("ERP_MANAGEMENT_SOURCE_CORRECTION");

      await expect(correct("70", 0)).rejects.toMatchObject({ code: "STALE_DOCUMENT" });
      expect(await correct("65", 1)).toMatchObject({ changed: false });
      // A decrease back below the original reverses relative to the effective rate only.
      const down = await correct("58", 1);
      expect(down).toMatchObject({
        revision: 2,
        delta: "-70.00",
        supplierDelta: "-56.00",
        returnedDelta: "-14.00",
        stockDelta: "-28.00",
        soldDelta: "-28.00",
      });
      expect(await supplierBalance(w, c.sup)).toBe(supplierBefore - 16);
      expect(await stockValue(w, c.item)).toBe(272);
      // Purchases is outside operating expenses: Net Position moved by the sold share only (-20 then +28).
      const recon = await readErpNetPositionReconciliation(w.companyId, up.date, true, false, []);
      expect(recon.containerCostCorrectionEffect).toBe(8);

      const read = await w.agent.get("/api/purchase-orders/" + c.po + "/management-line-corrections");
      expect(read.status, read.text).toBe(200);
      expect(read.body.lines[0]).toMatchObject({ id: c.line, rate: "60.00", effectiveRate: "58.00", revision: 2 });
      const post = await w.agent
        .post("/api/purchase-order-lines/" + c.line + "/management-correction")
        .send({ newRate: "59", expectedRevision: 1, reason: "stale", allocations: [] });
      expect(post.status, post.text).toBe(409);

      await expect(
        db.transaction((tx) => tx.execute(sql`UPDATE po_line_items SET rate=58 WHERE id=${c.line}`))
      ).rejects.toMatchObject({ cause: { message: expect.stringMatching(/immutable/i) } });
      await expect(
        db.transaction((tx) => tx.execute(sql`UPDATE purchase_orders SET items_total=1 WHERE id=${c.po}`))
      ).rejects.toMatchObject({ cause: { message: expect.stringMatching(/immutable/i) } });
      await expect(
        db.transaction((tx) =>
          tx.execute(
            sql`DELETE FROM inventory_value_movements WHERE company_id=${w.companyId} AND source_type='management-container-line'`
          )
        )
      ).rejects.toMatchObject({ cause: { message: expect.stringMatching(/immutable/i) } });
      await expect(
        db.transaction((tx) =>
          tx.execute(sql`UPDATE erp_management_source_revisions SET reason='x' WHERE source_kind='container-line'`)
        )
      ).rejects.toThrow();
    });
  }, 60000);

  it("allocates landing-charge changes around supplier-returned quantities", async () => {
    await withFactoryWorld(async (w) => {
      const c = await containerWorld(w);
      await closeBooks(w, "2026-01-31");
      const actor = { role: "Admin", userId: w.userId, username: w.username };
      const result = (await db.transaction((tx) =>
        correctClosedOffloadCostTx(tx, {
          companyId: w.companyId,
          offloadId: c.offload,
          voucherId: c.charge,
          actor,
          reason: "Duty assessment confirmed",
          newAmount: "150",
          expectedRevision: 0,
          allocations: [{ stockItemId: c.item, locationId: w.locationId, quantity: "4" }],
        })
      )) as Awaited<ReturnType<typeof correctClosedOffloadCostTx>> & { date: string };
      // 50 over 10 units: 2 returned (10), 4 on hand (20), 4 sold (20).
      expect(result).toMatchObject({
        changed: true,
        delta: "50.00",
        returnedDelta: "10.00",
        stockDelta: "20.00",
        soldDelta: "20.00",
      });
      expect(await stockValue(w, c.item)).toBe(300);
      expect(await accountBalance(w, c.dutyExpense)).toBe(150);
      expect(await accountBalance(w, c.cash)).toBe(-150);
      // Duty expense is excluded from operating expenses here: sold (20) and returned (10) shares left Net Position.
      expect(
        (await readErpNetPositionReconciliation(w.companyId, defined(result.date, "result.date"), true, false, []))
          .containerCostCorrectionEffect
      ).toBe(-30);
    });
  }, 60000);

  it("refuses ambiguous or unsupported sources without posting", async () => {
    await withFactoryWorld(async (w) => {
      const c = await containerWorld(w);
      // Not yet in a closed period.
      const actor = { role: "Admin", userId: w.userId, username: w.username };
      const attempt = () =>
        db.transaction((tx) =>
          correctClosedContainerLineTx(tx, {
            companyId: w.companyId,
            poLineId: c.line,
            newRate: "65",
            expectedRevision: 0,
            reason: "check",
            actor,
            allocations: [],
          })
        );
      await expect(attempt()).rejects.toMatchObject({ code: "MANAGEMENT_SOURCE_REVIEW_REQUIRED" });
      await w.q(
        "INSERT INTO po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total) VALUES($1,$2,'Duplicate',1,1,1)",
        [c.po, c.item]
      );
      await closeBooks(w, "2026-01-31");
      await expect(attempt()).rejects.toMatchObject({ message: expect.stringMatching(/share this product/) });
      const count = await w.q("SELECT count(*)::int AS n FROM erp_management_source_revisions WHERE company_id=$1", [
        w.companyId,
      ]);
      expect(count[0].n).toBe(0);
    });
  }, 60000);
});
