/**
 * One-time repair for the 23 Online Retail cost-only adjustments observed on
 * 2026-11-30. Dry-run simulates the complete audited transaction and rolls it
 * back. Only --apply --confirm=ONLINE_RETAIL_COST_23 commits. Never run as part
 * of a deploy or against a different company/receipt.
 */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, pool } from "../server/db";
import { companies, retailProductVariants, retailVariantInventory, retailStockOperations, voucherEntries, vouchers } from "../shared/schema";
import { toMoney } from "../server/lib/money";
import { assertTransactionCompanyScope } from "../server/services/security/transactionCompanyScope";
import { correctRetailSupplierPurchaseCostTx } from "../server/services/retail/retail-supplier-purchase-cost-correction/retailSupplierPurchaseCostCorrection";
import { retailInventoryReconciliationTx } from "../server/services/retail/retailInventoryJournal";

const companyId = 22;
const targets = [
  { variantId: 31, productId: 31, voucherId: 18729, receiptId: 5, barcode: "2000000000305" },
  { variantId: 30, productId: 30, voucherId: 18730, receiptId: 5, barcode: "2000000000299" },
  { variantId: 29, productId: 29, voucherId: 18731, receiptId: 5, barcode: "2000000000282" },
  { variantId: 11, productId: 11, voucherId: 18732, receiptId: 4, barcode: "2000000000107" },
  { variantId: 8, productId: 8, voucherId: 18733, receiptId: 4, barcode: "2000000000077" },
  { variantId: 7, productId: 7, voucherId: 18734, receiptId: 4, barcode: "2000000000060" },
  { variantId: 3, productId: 3, voucherId: 18739, receiptId: 4, barcode: "2000000000022" },
  { variantId: 4, productId: 4, voucherId: 18740, receiptId: 4, barcode: "2000000000039" },
  { variantId: 6, productId: 6, voucherId: 18741, receiptId: 4, barcode: "2000000000053" },
  { variantId: 9, productId: 9, voucherId: 18742, receiptId: 4, barcode: "2000000000084" },
  { variantId: 13, productId: 13, voucherId: 18743, receiptId: 5, barcode: "2000000000121" },
  { variantId: 14, productId: 14, voucherId: 18744, receiptId: 5, barcode: "2000000000138" },
  { variantId: 16, productId: 16, voucherId: 18745, receiptId: 5, barcode: "2000000000152" },
  { variantId: 17, productId: 17, voucherId: 18746, receiptId: 5, barcode: "2000000000169" },
  { variantId: 18, productId: 18, voucherId: 18747, receiptId: 5, barcode: "2000000000176" },
  { variantId: 19, productId: 19, voucherId: 18748, receiptId: 5, barcode: "2000000000183" },
  { variantId: 20, productId: 20, voucherId: 18749, receiptId: 5, barcode: "2000000000190" },
  { variantId: 21, productId: 21, voucherId: 18750, receiptId: 5, barcode: "2000000000206" },
  { variantId: 24, productId: 24, voucherId: 18751, receiptId: 5, barcode: "2000000000237" },
  { variantId: 25, productId: 25, voucherId: 18752, receiptId: 5, barcode: "2000000000244" },
  { variantId: 26, productId: 26, voucherId: 18753, receiptId: 5, barcode: "2000000000251" },
  { variantId: 27, productId: 27, voucherId: 18754, receiptId: 5, barcode: "2000000000268" },
  { variantId: 28, productId: 28, voucherId: 18755, receiptId: 5, barcode: "2000000000275" },
];
const apply = process.argv.includes("--apply");
if (apply && !process.argv.includes("--confirm=ONLINE_RETAIL_COST_23")) throw new Error("Explicit repair confirmation required");
const actor = { userId: "system", username: "approved-retail-original-cost-repair" };
function check(ok: unknown, why: string): asserts ok {
  if (!ok) throw new Error("Retail 23-journal repair refused: " + why);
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
      check(journals.length === targets.length, "one of the 23 observed journals is missing");
      const journalById = new Map(journals.map(v => [v.id, v]));
      check(journals.every(v => Number(v.totalAmount) === 1 && v.voucherNumber.startsWith("RETAIL-STK-PRODUCT-")
        && (!v.deletedAt || v.voucherNumber.endsWith("~DEL" + v.id))), "journal before-image changed");
      const remaining = targets.filter(t => !journalById.get(t.voucherId)?.deletedAt);
      const prior4 = targets.filter(t => t.receiptId === 4 && journalById.get(t.voucherId)?.deletedAt).length;
      const prior5 = targets.filter(t => t.receiptId === 5 && journalById.get(t.voucherId)?.deletedAt).length;
      const totalsBefore = [10 - prior4, 19 - prior5];
      check(Number(originalRows[0].totalAmount) === totalsBefore[0] &&
        Number(originalRows[1].totalAmount) === totalsBefore[1],
        "original amounts changed; review instead of rerunning this repair");
      const payable = async () => {
        const [row] = await tx.select({
          total: sql<string>`COALESCE(SUM(${voucherEntries.creditAmount} - ${voucherEntries.debitAmount}), 0)`,
        }).from(voucherEntries).innerJoin(vouchers, and(eq(vouchers.id, voucherEntries.voucherId),
          eq(vouchers.companyId, voucherEntries.companyId))).where(and(
          eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), eq(vouchers.optional, false),
          eq(voucherEntries.supplierId, 31),
        ));
        return toMoney(row?.total ?? "0");
      };
      const payableBefore = await payable();
      const inventoryBefore = await retailInventoryReconciliationTx(tx, companyId);
      check(Number(inventoryBefore.difference) === 0, "inventory was not reconciled before repair");
      for (const target of [...targets].sort((a, b) => a.variantId - b.variantId)) {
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
        const items = receipt.metadata.items;
        check(Array.isArray(items), "supplier receipt items missing");
        const item = items.find((line: unknown) => !!line && typeof line === "object"
          && Number((line as Record<string, unknown>).variantId) === target.variantId) as Record<string, unknown> | undefined;
        const alreadyRetired = !!journalById.get(target.voucherId)?.deletedAt;
        check(item && String(item.barcode) === target.barcode && Number(item.quantity) === 1
          && Number(item.unitCost) === (alreadyRetired ? 0 : 1),
          "receipt item cost or identity changed: " + target.variantId);
        if (alreadyRetired) continue;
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
      check(Number(revised[0].totalAmount) === 3 && Number(revised[1].totalAmount) === 3,
        "original corrected totals do not match $3 and $3");
      const payableAfter = await payable();
      check(payableBefore.minus(payableAfter).eq(remaining.length), "supplier payable delta does not reconcile");
      const retired = await tx.select().from(vouchers).where(and(eq(vouchers.companyId, companyId),
        inArray(vouchers.id, targets.map(t => t.voucherId))));
      check(retired.every(v => v.deletedAt && v.voucherNumber.endsWith("~DEL" + v.id)), "not every extra voucher was retired");
      const report = {
        status: apply ? "applied" : "preview (rolled back)", companyId,
        originalVoucherIds: originalIds, totalsBefore, totalsAfter: [3, 3],
        supplierPayableBefore: payableBefore.toFixed(2), supplierPayableAfter: payableAfter.toFixed(2),
        supplierPayableDecrease: remaining.length, retiredVoucherIds: remaining.map(t => t.voucherId),
        alreadyRetiredCount: targets.length - remaining.length,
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
