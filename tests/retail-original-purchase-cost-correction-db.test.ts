import { retailSupplierReceiptDaybookCteForUser } from "../server/routes/voucher/retailSupplierReceiptDaybookSql";
import type { PoolClient } from "pg";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { retailProductVariants } from "../shared/schema";
import { db } from "../server/db";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { postRetailSupplierPurchase } from "../server/services/retail/retail-supplier-purchase/retailSupplierPurchaseService";
import { writeVariantInventoryWithMovement } from "../server/services/retail/retailProductStockWrites";
import {
  trackRetailStockValueTx,
  retailInventoryReconciliationTx,
} from "../server/services/retail/retailInventoryJournal";
import { addMovement, lockInventoryRow, setInventoryQuantity } from "../server/services/retail/retailStockLedger";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createRetailSaleInTx } from "../server/services/retail/retail-sale/createRetailSaleInTx";
import { deleteRetailSystemVoucherTx } from "../server/services/retail/retail-voucher-deletion/retailVoucherDeletion";

let seq = 0;
async function seed(client: PoolClient, singleItem = false) {
  const tag = "RSCC" + process.pid + "-" + ++seq;
  const companyId = Number(
    (
      await client.query("INSERT INTO companies(code,name,company_type) VALUES($1,$2,'retail') RETURNING id", [
        tag,
        tag,
      ])
    ).rows[0].id
  );
  const location = async (suffix: string) =>
    Number(
      (
        await client.query("INSERT INTO locations(company_id,code,name,active) VALUES($1,$2,$3,true) RETURNING id", [
          companyId,
          tag + suffix,
          tag + suffix,
        ])
      ).rows[0].id
    );
  const locationId = await location("-MAIN");
  const destinationId = await location("-SHOP");
  const supplierId = Number(
    (
      await client.query(
        "INSERT INTO suppliers(company_id,code,legal_name,email,active) VALUES($1,$2,'Vendor','v@x.test',true) RETURNING id",
        [companyId, tag]
      )
    ).rows[0].id
  );
  const userId = String(
    (await client.query("INSERT INTO users(username,password) VALUES($1,'x') RETURNING id", [tag])).rows[0].id
  );
  const invoiceDate = await companyBusinessDate(companyId);
  await client.query(
    "INSERT INTO retail_inventory_openings(company_id,opening_date,sub_ledger_value,ledger_balance_before,amount,plan_hash,applied_by) VALUES($1,$2,0,0,0,'hash',$3)",
    [companyId, invoiceDate, userId]
  );
  const actor = { userId, username: tag };
  const receipt = await postRetailSupplierPurchase(companyId, actor, {
    idempotencyKey: tag + "-receipt-00000",
    supplierId,
    locationId,
    invoiceReference: tag,
    invoiceDate,
    lines: [
      {
        rowNumber: 2,
        name: "Test style",
        brand: "Test",
        category: "Clothing",
        color: "Blue",
        size: "M",
        quantity: 3,
        costPrice: 1,
        sellingPrice: 15,
      },
      ...(singleItem
        ? []
        : [
            {
              rowNumber: 3,
              name: "Test style",
              brand: "Test",
              category: "Clothing",
              color: "Blue",
              size: "L",
              quantity: 2,
              costPrice: 4,
              sellingPrice: 20,
            },
          ]),
    ],
  });
  const variantId = receipt.items[0].variantId;
  const productId = Number(
    (await client.query("SELECT product_id FROM retail_product_variants WHERE id=$1", [variantId])).rows[0].product_id
  );
  return { companyId, supplierId, locationId, destinationId, actor, receipt, variantId, productId, tag, invoiceDate };
}
type World = Awaited<ReturnType<typeof seed>>;

async function editCost(client: PoolClient, w: World, next: number, previous: number, permitted = true) {
  const stocks = (
    await client.query(
      "SELECT location_id, quantity FROM retail_variant_inventory WHERE company_id=$1 AND variant_id=$2",
      [w.companyId, w.variantId]
    )
  ).rows.map((row) => ({
    locationId: Number(row.location_id),
    quantity: Number(row.quantity),
    expectedQuantity: Number(row.quantity),
  }));
  return db.transaction(async (tx) => {
    await tx
      .update(retailProductVariants)
      .set({ cost: String(next) })
      .where(and(eq(retailProductVariants.companyId, w.companyId), eq(retailProductVariants.id, w.variantId)));
    await writeVariantInventoryWithMovement(tx, {
      companyId: w.companyId,
      variantId: w.variantId,
      cost: next,
      previousCost: previous,
      mayEditPurchase: permitted,
      stocks,
      createdBy: w.actor.userId,
      username: w.actor.username,
      referenceType: "retail_product_edit",
      referenceId: String(w.productId),
      eventPrefix: w.tag + "-edit-" + ++seq,
    });
  });
}
async function purchaseState(client: PoolClient, w: World) {
  const result = await client.query(
    `SELECT v.id, v.voucher_number, v.total_amount::float8 AS amount,
       SUM(e.debit_amount)::float8 AS debit, SUM(e.credit_amount)::float8 AS credit
       FROM vouchers v JOIN voucher_entries e ON e.voucher_id=v.id
       WHERE v.company_id=$1 AND v.deleted_at IS NULL AND NOT v.optional
       GROUP BY v.id ORDER BY v.id`,
    [w.companyId]
  );
  const [source] = result.rows.filter((row) => row.id === w.receipt.voucherId);
  const meta = (await client.query("SELECT metadata FROM retail_stock_operations WHERE id=$1", [w.receipt.operationId]))
    .rows[0].metadata;
  const stock = (
    await client.query(
      "SELECT location_id, quantity::float8 AS quantity, average_cost::float8 AS cost FROM retail_variant_inventory WHERE company_id=$1 AND variant_id=$2 ORDER BY location_id",
      [w.companyId, w.variantId]
    )
  ).rows;
  return {
    source,
    journals: result.rows.filter((row) => row.voucher_number.startsWith("RETAIL-STK-PRODUCT-")),
    meta,
    stock,
  };
}

describe("Retail supplier original voucher correction", () => {
  it("keeps the original receipt and stock when its entire cost becomes zero, then reprices it without duplicate active journals", async () => {
    await withRolledBackPool(async (client) => {
      const w = await seed(client, true);
      const originalId = w.receipt.voucherId;
      const originalNumber = "RETAIL-SUP-" + w.receipt.operationId;
      const supplierPayable = async () =>
        Number(
          (
            await client.query(
              `SELECT COALESCE(SUM(e.credit_amount-e.debit_amount),0)::float8 AS payable
         FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id
         WHERE v.company_id=$1 AND e.supplier_id=$2 AND v.deleted_at IS NULL AND NOT v.optional`,
              [w.companyId, w.supplierId]
            )
          ).rows[0].payable
        );
      const activePurchase = async () =>
        (
          await client.query(
            "SELECT id, total_amount::float8 AS amount FROM vouchers WHERE company_id=$1 AND voucher_number=$2 AND deleted_at IS NULL",
            [w.companyId, originalNumber]
          )
        ).rows;
      expect(await supplierPayable()).toBe(3);
      await editCost(client, w, 0, 1);
      const zero = await purchaseState(client, w);
      expect(zero.meta).toMatchObject({
        voucherId: originalId,
        purchaseTotal: "0.000000",
        baseTotal: "0.000000",
        zeroValuePosting: {
          retiredVoucherId: originalId,
          previousNativeTotal: "3.000000",
          previousBaseTotal: "3.000000",
        },
      });
      expect(zero.meta.items[0].unitCost).toBe("0.0000");
      expect(zero.stock).toEqual([{ location_id: w.locationId, quantity: 3, cost: 0 }]);
      expect(zero.journals).toHaveLength(0);
      const receiptCte = retailSupplierReceiptDaybookCteForUser(
        ["v.company_id = $1", "v.deleted_at IS NULL"],
        { role: "Admin", userId: w.actor.userId }, () => { throw new Error("Unexpected bind"); },
      );
      const listZeroReceipts = async () => (await client.query(
        `WITH ${receiptCte} SELECT payload FROM retail_receipt_rows`, [w.companyId]
      )).rows;
      expect(await listZeroReceipts()).toEqual([{ payload: expect.objectContaining({
        retailPurchaseId: w.receipt.operationId, voucherType: "Stock Receipt", totalAmount: "0",
        voucherNumber: originalNumber,
      }) }]);
      expect(await activePurchase()).toEqual([]);
      expect(await supplierPayable()).toBe(0);
      expect(await retailInventoryReconciliationTx(db, w.companyId)).toMatchObject({ difference: "0.00" });
      await editCost(client, w, 0, 0);
      expect(await purchaseState(client, w)).toEqual(zero);

      await editCost(client, w, 2, 0);
      const repriced = await purchaseState(client, w);
      expect(repriced.meta).toMatchObject({ purchaseTotal: "6.000000", baseTotal: "6.000000", zeroValuePosting: null });
      expect(repriced.meta.voucherId).not.toBe(originalId);
      expect(await listZeroReceipts()).toEqual([]);
      expect(await activePurchase()).toEqual([{ id: repriced.meta.voucherId, amount: 6 }]);
      expect(repriced.stock).toEqual([{ location_id: w.locationId, quantity: 3, cost: 2 }]);
      expect(repriced.journals).toHaveLength(0);
      expect(await supplierPayable()).toBe(6);
      expect(await retailInventoryReconciliationTx(db, w.companyId)).toMatchObject({ difference: "0.00" });

      await editCost(client, w, 0, 2);
      expect(await activePurchase()).toEqual([]);
      expect(await supplierPayable()).toBe(0);
      expect((await purchaseState(client, w)).meta.zeroValuePosting.retiredVoucherId).toBe(repriced.meta.voucherId);
      await editCost(client, w, 1, 0);
      expect(await supplierPayable()).toBe(3);
      expect(await activePurchase()).toHaveLength(1);
      expect(await retailInventoryReconciliationTx(db, w.companyId)).toMatchObject({ difference: "0.00" });
    });
  });

  it("allows correcting the original purchase after a fully deleted POS sale restores transferred stock", async () => {
    await withRolledBackPool(async (client) => {
      const w = await seed(client);
      await db.transaction(async (tx) => {
        await lockInventoryRow(tx, w.companyId, w.variantId, w.locationId);
        await lockInventoryRow(tx, w.companyId, w.variantId, w.destinationId);
        await setInventoryQuantity(tx, w.companyId, w.variantId, w.locationId, 2, 1);
        await setInventoryQuantity(tx, w.companyId, w.variantId, w.destinationId, 1, 1);
        for (const movement of [
          { locationId: w.locationId, movementType: "transfer_out", before: 3, after: 2, quantityDelta: -1 },
          { locationId: w.destinationId, movementType: "transfer_in", before: 0, after: 1, quantityDelta: 1 },
        ]) {
          await addMovement(tx, {
            ...movement,
            companyId: w.companyId,
            variantId: w.variantId,
            referenceType: "retail_transfer",
            referenceId: w.tag + "-transfer",
            eventKey: w.tag + "-" + movement.movementType,
            createdBy: w.actor.userId,
          });
        }
      });
      const { saleId } = await db.transaction((tx) =>
        createRetailSaleInTx(tx, {
          companyId: w.companyId,
          locationId: w.destinationId,
          idempotencyKey: w.tag + "-sale",
          userId: w.actor.userId,
          username: w.actor.username,
          canSellNegativeStock: false,
          items: [{ variantId: w.variantId, quantity: 1 }],
        })
      );
      const sale = (
        await client.query("SELECT accounting_voucher_id FROM retail_pos_sales WHERE company_id=$1 AND id=$2", [
          w.companyId,
          saleId,
        ])
      ).rows[0];
      const voucherId = Number(sale.accounting_voucher_id);
      expect(voucherId).toBeGreaterThan(0);
      const sold = await purchaseState(client, w);
      await expect(editCost(client, w, 0, 1)).rejects.toThrow(/not been fully canceled/);
      expect(await purchaseState(client, w)).toEqual(sold);

      await db.transaction((tx) => deleteRetailSystemVoucherTx(tx, w.companyId, voucherId, w.actor));
      const restored = await purchaseState(client, w);
      expect(restored.stock.map((row) => [row.quantity, row.cost])).toEqual([
        [2, 1],
        [1, 1],
      ]);
      await editCost(client, w, 0, 1);
      const after = await purchaseState(client, w);
      expect(after.source).toMatchObject({ id: w.receipt.voucherId, amount: 8, debit: 8, credit: 8 });
      expect(after.meta.items[0].unitCost).toBe("0.0000");
      expect(after.stock.map((row) => [row.quantity, row.cost])).toEqual([
        [2, 0],
        [1, 0],
      ]);
      expect(after.journals).toHaveLength(0);
      const canceled = (
        await client.query("SELECT status FROM retail_pos_sales WHERE company_id=$1 AND id=$2", [w.companyId, saleId])
      ).rows[0];
      expect(canceled.status).toBe("canceled");
      const oldVoucher = (
        await client.query("SELECT voucher_number, deleted_at FROM vouchers WHERE id=$1 AND company_id=$2", [
          voucherId,
          w.companyId,
        ])
      ).rows[0];
      expect(oldVoucher.deleted_at).toBeTruthy();
      expect(oldVoucher.voucher_number).toBe("RETAIL-SALE-" + saleId + "~DEL" + voucherId);
      expect(await retailInventoryReconciliationTx(db, w.companyId)).toMatchObject({ difference: "0.00" });
      await editCost(client, w, 2, 0);
      const repeated = await purchaseState(client, w);
      expect(repeated.source).toMatchObject({ id: w.receipt.voucherId, amount: 14, debit: 14, credit: 14 });
      expect(repeated.stock.map((row) => [row.quantity, row.cost])).toEqual([
        [2, 2],
        [1, 2],
      ]);
      expect(repeated.journals).toHaveLength(0);
      expect(await retailInventoryReconciliationTx(db, w.companyId)).toMatchObject({ difference: "0.00" });
    });
  });

  it("does not accept restored quantities alone when POS accounting retirement evidence is inconsistent", async () => {
    await withRolledBackPool(async (client) => {
      const w = await seed(client);
      const { saleId } = await db.transaction((tx) =>
        createRetailSaleInTx(tx, {
          companyId: w.companyId,
          locationId: w.locationId,
          idempotencyKey: w.tag + "-unreversed-sale",
          userId: w.actor.userId,
          canSellNegativeStock: false,
          items: [{ variantId: w.variantId, quantity: 1 }],
        })
      );
      const sale = (
        await client.query("SELECT accounting_voucher_id FROM retail_pos_sales WHERE company_id=$1 AND id=$2", [
          w.companyId,
          saleId,
        ])
      ).rows[0];
      await db.transaction((tx) =>
        deleteRetailSystemVoucherTx(tx, w.companyId, Number(sale.accounting_voucher_id), w.actor)
      );
      // Model incomplete or corrupted accounting evidence in a rolled-back test:
      // a canceled sale and restored stock must not authorize a receipt rewrite
      // if the original posting was not correctly retired.
      await client.query(
        "UPDATE accounting_posting_requests SET idempotency_key=$1 WHERE company_id=$2 AND voucher_id=$3",
        ["retail-pos-sale:" + saleId, w.companyId, sale.accounting_voucher_id]
      );
      const before = await purchaseState(client, w);
      await expect(editCost(client, w, 0, 1)).rejects.toThrow(/not retired through its full stock reversal/);
      expect(await purchaseState(client, w)).toEqual(before);
    });
  });

  it("edits the original voucher and receipt without a new journal or quantity change, even after a transfer", async () => {
    await withRolledBackPool(async (client) => {
      const w = await seed(client);
      await db.transaction(async (tx) => {
        await lockInventoryRow(tx, w.companyId, w.variantId, w.locationId);
        await lockInventoryRow(tx, w.companyId, w.variantId, w.destinationId);
        await setInventoryQuantity(tx, w.companyId, w.variantId, w.locationId, 2, 1);
        await setInventoryQuantity(tx, w.companyId, w.variantId, w.destinationId, 1, 1);
        for (const movement of [
          { locationId: w.locationId, movementType: "transfer_out", before: 3, after: 2, quantityDelta: -1 },
          { locationId: w.destinationId, movementType: "transfer_in", before: 0, after: 1, quantityDelta: 1 },
        ]) {
          await addMovement(tx, {
            ...movement,
            companyId: w.companyId,
            variantId: w.variantId,
            referenceType: "retail_transfer",
            referenceId: w.tag + "-transfer",
            eventKey: w.tag + "-" + movement.movementType,
            createdBy: w.actor.userId,
          });
        }
      });
      await editCost(client, w, 0, 1);
      const after = await purchaseState(client, w);
      expect(after.source).toMatchObject({
        id: w.receipt.voucherId,
        voucher_number: "RETAIL-SUP-" + w.receipt.operationId,
        amount: 8,
        debit: 8,
        credit: 8,
      });
      expect(after.meta.purchaseTotal).toBe("8.000000");
      expect(after.meta.items[0].unitCost).toBe("0.0000");
      expect(after.meta.items[1].unitCost).toBe("4.0000");
      expect(after.stock.map((row) => [row.quantity, row.cost])).toEqual([
        [2, 0],
        [1, 0],
      ]);
      expect(after.journals).toHaveLength(0);
      expect(await retailInventoryReconciliationTx(db, w.companyId)).toMatchObject({ difference: "0.00" });
      await editCost(client, w, 0, 0);
      expect(await purchaseState(client, w)).toEqual(after);
    });
  });

  it("folds a verified pre-existing cost journal into the same original voucher when the product is saved again", async () => {
    await withRolledBackPool(async (client) => {
      const w = await seed(client);
      const legacyId = await db.transaction(async (tx) => {
        const tracker = await trackRetailStockValueTx(tx, w.companyId, [
          { variantId: w.variantId, locationId: w.locationId },
        ]);
        await setInventoryQuantity(tx, w.companyId, w.variantId, w.locationId, 3, 0);
        await tx.update(retailProductVariants).set({ cost: "0" }).where(eq(retailProductVariants.id, w.variantId));
        return tracker.post({
          kind: "product",
          sourceId: w.tag + "-legacy",
          description: "Retail product stock · product " + w.productId + " · variant " + w.variantId,
          actor: w.actor,
        });
      });
      expect(legacyId).toBeTruthy();
      const before = await purchaseState(client, w);
      expect(before.source.amount).toBe(11);
      expect(before.journals).toHaveLength(1);
      await editCost(client, w, 0, 0);
      const after = await purchaseState(client, w);
      expect(after.source.amount).toBe(8);
      expect(after.stock).toEqual(before.stock);
      expect(after.journals).toHaveLength(0);
      const retired = (await client.query("SELECT deleted_at, voucher_number FROM vouchers WHERE id=$1", [legacyId]))
        .rows[0];
      expect(retired.deleted_at).toBeTruthy();
      expect(retired.voucher_number).toMatch(/~DEL\d+$/);
      expect(await retailInventoryReconciliationTx(db, w.companyId)).toMatchObject({ difference: "0.00" });
    });
  });

  it("refuses unauthorized corrections and preserves weighted average cost on a price-only edit", async () => {
    await withRolledBackPool(async (client) => {
      const w = await seed(client);
      const baseline = await purchaseState(client, w);
      await expect(editCost(client, w, 0, 1, false)).rejects.toThrow(/administrator or owner/);
      expect(await purchaseState(client, w)).toEqual(baseline);
      await postRetailSupplierPurchase(w.companyId, w.actor, {
        idempotencyKey: w.tag + "-receipt-00001",
        supplierId: w.supplierId,
        locationId: w.locationId,
        invoiceReference: w.tag + "-second",
        invoiceDate: w.invoiceDate,
        lines: [
          {
            rowNumber: 2,
            name: "Test style",
            brand: "Test",
            category: "Clothing",
            color: "Blue",
            size: "M",
            barcode: w.receipt.items[0].barcode,
            quantity: 3,
            costPrice: 3,
            sellingPrice: 18,
          },
        ],
      });
      const mixed = await purchaseState(client, w);
      expect(mixed.stock[0].cost).toBe(2);
      await editCost(client, w, 3, 3);
      expect(await purchaseState(client, w)).toEqual(mixed);
      await expect(editCost(client, w, 1, 3)).rejects.toThrow(/exactly one supplier receipt/);
      expect(await purchaseState(client, w)).toEqual(mixed);
    });
  });
});
