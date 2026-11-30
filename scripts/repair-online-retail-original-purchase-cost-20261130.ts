/**
 * One-time repair for the six Online Retail cost-only adjustments observed on
 * 2026-11-30. Dry-run simulates the complete audited transaction and rolls it
 * back. Only --apply --confirm=ONLINE_RETAIL_COST_6 commits. Never run as part
 * of a deploy or against a different company/receipt.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, pool } from "../server/db";
import { companies, retailProductVariants, retailVariantInventory, retailStockOperations, vouchers } from "../shared/schema";
import { assertTransactionCompanyScope } from "../server/services/security/transactionCompanyScope";
import { correctRetailSupplierPurchaseCostTx } from "../server/services/retail/retailSupplierPurchaseCostCorrection";
import { retailInventoryReconciliationTx } from "../server/services/retail/retailInventoryJournal";

const companyId = 22;
const targets = [
  { variantId: 7, productId: 7, voucherId: 18734, receiptId: 4, barcode: "2000000000060" },
  { variantId: 8, productId: 8, voucherId: 18733, receiptId: 4, barcode: "2000000000077" },
  { variantId: 11, productId: 11, voucherId: 18732, receiptId: 4, barcode: "2000000000107" },
  { variantId: 29, productId: 29, voucherId: 18731, receiptId: 5, barcode: "2000000000282" },
  { variantId: 30, productId: 30, voucherId: 18730, receiptId: 5, barcode: "2000000000299" },
  { variantId: 31, productId: 31, voucherId: 18729, receiptId: 5, barcode: "2000000000305" },
];
const apply = process.argv.includes("--apply");
if (apply && !process.argv.includes("--confirm=ONLINE_RETAIL_COST_6")) throw new Error("Explicit repair confirmation required");
const actor = { userId: "system", username: "approved-retail-original-cost-repair" };
function check(ok: unknown, why: string): asserts ok {
  if (!ok) throw new Error("Retail six-journal repair refused: " + why);
}
class PreviewRollback extends Error {
  constructor(readonly report: unknown) { super("Preview rolled back"); }
}
async function main() {
  try {
    const result = await db.transaction(async tx => {
      await assertTransactionCompanyScope(tx, companyId);
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${20261130}, ${companyId})`);
      const [company] = await tx.select().from(companies).where(eq(companies.id, companyId));
      check(company?.name === "ONLINE RETAIL" && company.companyType === "retail", "wrong company");
      const originalIds = [18554, 18557];
      const originalRows = await tx.select().from(vouchers).where(and(eq(vouchers.companyId, companyId),
        inArray(vouchers.id, originalIds))).orderBy(vouchers.id).for("update");
      check(originalRows.length === 2 && originalRows[0].voucherNumber === "RETAIL-SUP-4"
        && originalRows[1].voucherNumber === "RETAIL-SUP-5" && originalRows.every(v => !v.deletedAt),
        "original voucher identity changed");
      const journals = await tx.select().from(vouchers).where(and(eq(vouchers.companyId, companyId),
        inArray(vouchers.id, targets.map(t => t.voucherId)))).orderBy(vouchers.id).for("update");
      check(journals.length === targets.length, "one of the six observed journals is missing");
      if (journals.every(v => v.deletedAt && v.voucherNumber.endsWith("~DEL" + v.id))) {
        check(Number(originalRows[0].totalAmount) === 7 && Number(originalRows[1].totalAmount) === 16,
          "already retired journals no longer match the corrected totals");
        return { status: "already corrected", originalVoucherIds: originalIds };
      }
      check(journals.every(v => !v.deletedAt && Number(v.totalAmount) === 1), "journal before-image changed");
      check(Number(originalRows[0].totalAmount) === 10 && Number(originalRows[1].totalAmount) === 19,
        "original amounts changed; review instead of rerunning this repair");
      const inventoryBefore = await retailInventoryReconciliationTx(tx, companyId);
      check(Number(inventoryBefore.difference) === 0, "inventory was not reconciled before repair");
      for (const target of targets) {
        const [variant] = await tx.select().from(retailProductVariants).where(and(
          eq(retailProductVariants.companyId, companyId), eq(retailProductVariants.id, target.variantId),
        )).for("update");
        check(variant?.productId === target.productId && variant.barcode === target.barcode && Number(variant.cost) === 0,
          "variant identity or corrected cost changed: " + target.variantId);
        const stocks = await tx.select().from(retailVariantInventory).where(and(
          eq(retailVariantInventory.companyId, companyId), eq(retailVariantInventory.variantId, target.variantId),
        )).orderBy(retailVariantInventory.locationId).for("update");
        check(stocks.reduce((n, row) => n + Number(row.quantity), 0) === 1 &&
          stocks.every(row => Number(row.averageCost) === 0 && Number(row.quantity) >= 0),
          "current stock value or quantity changed: " + target.variantId);
        const [receipt] = await tx.select().from(retailStockOperations).where(and(
          eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, target.receiptId),
          eq(retailStockOperations.operationType, "supplier_purchase"),
        )).for("update");
        check(receipt && Number(receipt.metadata.supplierId) === 31 &&
          Number(receipt.metadata.voucherId) === (target.receiptId === 4 ? 18554 : 18557),
          "supplier receipt identity changed");
        check(await correctRetailSupplierPurchaseCostTx(tx, {
          companyId, productId: target.productId, variantId: target.variantId, newUnitCost: 0,
          costChanged: false, quantitiesUnchanged: true, mayEditPurchase: true, actor,
          expectedLegacyVoucherIds: [target.voucherId],
        }), "cost correction was not applied");
      }
      const after = await retailInventoryReconciliationTx(tx, companyId);
      check(after.ledger === inventoryBefore.ledger && after.subLedger === inventoryBefore.subLedger
        && after.difference === inventoryBefore.difference, "inventory valuation changed unexpectedly");
      const revised = await tx.select().from(vouchers).where(and(eq(vouchers.companyId, companyId),
        inArray(vouchers.id, originalIds))).orderBy(vouchers.id);
      check(Number(revised[0].totalAmount) === 7 && Number(revised[1].totalAmount) === 16,
        "original corrected totals do not match $7 and $16");
      const retired = await tx.select().from(vouchers).where(and(eq(vouchers.companyId, companyId),
        inArray(vouchers.id, targets.map(t => t.voucherId))));
      check(retired.every(v => v.deletedAt && v.voucherNumber.endsWith("~DEL" + v.id)), "not every extra voucher was retired");
      const report = {
        status: apply ? "applied" : "preview (rolled back)", companyId,
        originalVoucherIds: originalIds, totalsBefore: [10, 19], totalsAfter: [7, 16],
        supplierPayableDecrease: 6, retiredVoucherIds: targets.map(t => t.voucherId),
        inventoryBefore, inventoryAfter: after,
      };
      if (!apply) throw new PreviewRollback(report);
      return report;
    });
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    if (error instanceof PreviewRollback) console.log(JSON.stringify(error.report, null, 2));
    else throw error;
  }
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(() => pool.end());
