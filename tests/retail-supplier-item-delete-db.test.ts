import type { PoolClient } from "pg";
import { and, eq } from "drizzle-orm";
import { db } from "../server/db";
import { retailProductVariants, retailStockOperations } from "../shared/schema";
import { postBalancedVoucherTx } from "../server/services/accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../server/services/accounting/database-posting-dependencies/databasePostingDependencies";
import { normalizeVoucherEntryAmounts } from "../server/services/accounting/currencyAmounts";
import { reviseRetailPurchaseForRemovedItemTx } from "../server/services/retail/reviseRetailPurchaseForRemovedItem";
import { addMovement, setInventoryQuantity } from "../server/services/retail/retailStockLedger";
import { retailInventoryReconciliationTx } from "../server/services/retail/retailInventoryJournal";
import { describe, expect, it } from "vitest";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { postRetailSupplierPurchase } from "../server/services/retail/retail-supplier-purchase/retailSupplierPurchaseService";
import {
  deleteRetailSupplierItem,
  previewRetailSupplierItemDeletion,
} from "../server/services/retail/retailSupplierItemDeletion";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { getRetailSupplierPurchaseDetail } from "../server/services/retail/retailSupplierPurchaseHistory";

let seq = 0;
async function seed(client: PoolClient) {
  const tag = "RSD" + process.pid + "-" + ++seq;
  const companyId = Number(
    (
      await client.query("INSERT INTO companies(code,name,company_type) VALUES($1,$2,'retail') RETURNING id", [
        tag,
        tag,
      ])
    ).rows[0].id
  );
  const locationId = Number(
    (
      await client.query("INSERT INTO locations(company_id,code,name,active) VALUES($1,$2,'Shop',true) RETURNING id", [
        companyId,
        tag,
      ])
    ).rows[0].id
  );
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
  const actor = { userId };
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
    ],
  });
  return { companyId, supplierId, locationId, actor, receipt };
}
async function state(client: PoolClient, w: Awaited<ReturnType<typeof seed>>) {
  const stock = (
    await client.query(
      "SELECT v.id,v.active,i.quantity::float8 AS quantity FROM retail_product_variants v JOIN retail_variant_inventory i ON i.variant_id=v.id AND i.company_id=v.company_id WHERE v.company_id=$1 ORDER BY v.id",
      [w.companyId]
    )
  ).rows;
  const balance = Number(
    (
      await client.query(
        "SELECT COALESCE(SUM(e.credit_amount-e.debit_amount),0)::float8 AS balance FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id WHERE v.company_id=$1 AND v.deleted_at IS NULL AND e.supplier_id=$2",
        [w.companyId, w.supplierId]
      )
    ).rows[0].balance
  );
  const vouchers = Number(
    (await client.query("SELECT COUNT(*) FROM vouchers WHERE company_id=$1", [w.companyId])).rows[0].count
  );
  return { stock, balance, vouchers };
}

describe("Retail supplier credit deletion", () => {
  it("removes only the selected receipt item at its original cost; refuses stale approval and double credit", async () => {
    await withRolledBackPool(async (client) => {
      const w = await seed(client);
      const first = w.receipt.items[0],
        second = w.receipt.items[1];
      const baseline = await state(client, w);
      expect(baseline.balance).toBe(11);
      const preview = await previewRetailSupplierItemDeletion(w.companyId, first.variantId);
      expect(preview).toMatchObject({ quantity: 3, amount: "3.00", supplierId: w.supplierId });
      expect(await state(client, w)).toEqual(baseline);
      await expect(deleteRetailSupplierItem(w.companyId, first.variantId, "0".repeat(64), w.actor)).rejects.toThrow(
        /changed/
      );
      expect(await state(client, w)).toEqual(baseline);
      const result = await deleteRetailSupplierItem(w.companyId, first.variantId, preview.confirmationHash, w.actor);
      const after = await state(client, w);
      expect(after.balance).toBe(8);
      expect(after.vouchers).toBe(baseline.vouchers);
      expect(after.stock).toEqual(
        expect.arrayContaining([
          { id: first.variantId, active: false, quantity: 0 },
          { id: second.variantId, active: true, quantity: 2 },
        ])
      );
      expect(result.voucherId).toBe(w.receipt.voucherId);
      const revised = await getRetailSupplierPurchaseDetail(w.companyId, w.receipt.operationId);
      expect(revised).toMatchObject({
        voucherId: w.receipt.voucherId,
        purchaseTotal: "8.000000",
        baseTotal: "8.000000",
        totalUnits: 2,
        movementsMatch: true,
        reprintAllowed: true,
      });
      expect(revised?.items.map((row) => row.variantId)).toEqual([second.variantId]);
      const voucher = (
        await client.query("SELECT total_amount::float8 AS total FROM vouchers WHERE id=$1", [w.receipt.voucherId])
      ).rows[0];
      expect(voucher.total).toBe(8);
      await expect(
        deleteRetailSupplierItem(w.companyId, first.variantId, preview.confirmationHash, w.actor)
      ).rejects.toThrow(/already deleted/);
      expect(await state(client, w)).toEqual(after);
    });
  });

  it("folds a legacy supplier credit into its invoice without changing stock or payable twice", async () => {
    await withRolledBackPool(async (client) => {
      const w = await seed(client);
      const plan = await previewRetailSupplierItemDeletion(w.companyId, w.receipt.items[0].variantId);
      // Recreate the old workflow: separate credit, zero stock, and a deletion operation.
      const legacy = await db.transaction(async (tx) => {
        const key = "supplier-item-delete:" + plan.movementId;
        const [operation] = await tx
          .insert(retailStockOperations)
          .values({
            companyId: w.companyId,
            operationType: "supplier_item_delete",
            idempotencyKey: key,
            referenceId: String(plan.operationId),
            createdBy: w.actor.userId,
            metadata: plan,
          })
          .returning({ id: retailStockOperations.id });
        const amounts = { transactionCurrency: plan.currency, baseCurrency: "USD", historicalRate: plan.exchangeRate };
        const dr = normalizeVoucherEntryAmounts({
          ...amounts,
          transactionDebitAmount: plan.amount,
          transactionCreditAmount: "0",
        });
        const cr = normalizeVoucherEntryAmounts({
          ...amounts,
          transactionDebitAmount: "0",
          transactionCreditAmount: plan.amount,
        });
        const posted = await postBalancedVoucherTx(
          tx,
          {
            voucher: {
              companyId: w.companyId,
              locationId: plan.locationId,
              voucherNumber: "RETAIL-SUP-DEL-" + operation.id,
              voucherType: "Journal",
              voucherDate: await companyBusinessDate(w.companyId, tx),
              totalAmount: dr.debitAmount,
              currency: plan.currency,
              exchangeRate: plan.exchangeRate,
              optional: false,
              sourceModule: "Retail",
              description: "Legacy item deletion",
            },
            entries: [
              { supplierId: plan.supplierId, ...dr },
              { ledgerAccountId: plan.inventoryAccountId, ...cr },
            ],
            source: {
              sourceType: "retail-supplier-item-delete",
              sourceId: String(plan.movementId),
              idempotencyKey: key,
            },
            actor: w.actor,
          },
          createDatabasePostingDependencies()
        );
        await setInventoryQuantity(tx, w.companyId, plan.variantId, plan.locationId, 0, 0);
        await addMovement(tx, {
          companyId: w.companyId,
          variantId: plan.variantId,
          locationId: plan.locationId,
          movementType: "supplier_item_delete",
          before: plan.quantity,
          after: 0,
          quantityDelta: -plan.quantity,
          eventKey: key,
          referenceType: "supplier_item_delete",
          referenceId: operation.id,
          createdBy: w.actor.userId,
          metadata: { ...plan, voucherId: posted.voucher.id },
        });
        await tx
          .update(retailProductVariants)
          .set({ active: false })
          .where(and(eq(retailProductVariants.companyId, w.companyId), eq(retailProductVariants.id, plan.variantId)));
        await tx
          .update(retailStockOperations)
          .set({ metadata: { ...plan, voucherId: posted.voucher.id } })
          .where(eq(retailStockOperations.id, operation.id));
        return { id: posted.voucher.id, operationId: operation.id };
      });
      const before = await state(client, w);
      const inventoryBefore = await retailInventoryReconciliationTx(db, w.companyId);
      expect(before.balance).toBe(8);
      expect(inventoryBefore.difference).toBe("0.00");
      await db.transaction((tx) =>
        reviseRetailPurchaseForRemovedItemTx(tx, plan, legacy.operationId, w.actor, legacy.id)
      );
      expect(await state(client, w)).toEqual(before);
      expect(await retailInventoryReconciliationTx(db, w.companyId)).toEqual(inventoryBefore);
      const retired = (await client.query("SELECT deleted_at, voucher_number FROM vouchers WHERE id=$1", [legacy.id]))
        .rows[0];
      expect(retired.deleted_at).toBeTruthy();
      expect(retired.voucher_number).toContain("~DEL");
      const detail = await getRetailSupplierPurchaseDetail(w.companyId, w.receipt.operationId);
      expect(detail).toMatchObject({ purchaseTotal: "8.000000", totalUnits: 2, reprintAllowed: true });
    });
  });

  it("refuses changed stock and variants outside the current company", async () => {
    await withRolledBackPool(async (client) => {
      const w = await seed(client);
      const variantId = w.receipt.items[0].variantId;
      await expect(previewRetailSupplierItemDeletion(w.companyId + 100000, variantId)).rejects.toThrow(/not active/);
      await client.query("UPDATE retail_variant_inventory SET quantity=2 WHERE company_id=$1 AND variant_id=$2", [
        w.companyId,
        variantId,
      ]);
      const baseline = await state(client, w);
      await expect(previewRetailSupplierItemDeletion(w.companyId, variantId)).rejects.toThrow(
        /complete original quantity/
      );
      expect(await state(client, w)).toEqual(baseline);
    });
  });
});
