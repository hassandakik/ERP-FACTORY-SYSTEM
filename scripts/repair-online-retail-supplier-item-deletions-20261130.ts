/**
 * One-time, explicitly scoped consolidation of the three Online Retail
 * item-deletion credits on 2026-11-27. Preview rolls back the entire transaction.
 * Apply only after reviewing the preview:
 *   npx tsx scripts/repair-online-retail-supplier-item-deletions-20261130.ts --apply --confirm=ONLINE_RETAIL_DELETE_3
 */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, pool } from "../server/db";
import {
  companies, retailProductVariants, retailVariantInventory, retailStockOperations,
  retailStockMovements, retailPosSaleItems, vouchers, voucherEntries,
} from "../shared/schema";
import { toMoney } from "../server/lib/money";
import { assertTransactionCompanyScope } from "../server/services/security/transactionCompanyScope";
import { retailInventoryReconciliationTx } from "../server/services/retail/retailInventoryJournal";
import { reviseRetailPurchaseForRemovedItemTx } from "../server/services/retail/reviseRetailPurchaseForRemovedItem";

const companyId = 22;
const supplierId = 31;
const locationId = 162;
const inventoryAccountId = 4502;
const targets = [
  { variantId: 5, barcode: "2000000000046", receiptId: 4, originalVoucherId: 18554, receiveId: 8, deleteId: 8, deleteMovementId: 37, legacyVoucherId: 18571 },
  { variantId: 15, barcode: "2000000000145", receiptId: 5, originalVoucherId: 18557, receiveId: 18, deleteId: 6, deleteMovementId: 35, legacyVoucherId: 18563 },
  { variantId: 22, barcode: "2000000000213", receiptId: 5, originalVoucherId: 18557, receiveId: 25, deleteId: 7, deleteMovementId: 36, legacyVoucherId: 18569 },
] as const;
const apply = process.argv.includes("--apply");
if (apply && !process.argv.includes("--confirm=ONLINE_RETAIL_DELETE_3")) throw new Error("Explicit confirmation required");
const actor = { userId: "system", username: "approved-retail-item-deletion-consolidation" };
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error("Retail item deletion cleanup refused: " + message);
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
      const legacyIds = targets.map(t => t.legacyVoucherId);
      const originalRows = await tx.select().from(vouchers).where(and(eq(vouchers.companyId, companyId),
        inArray(vouchers.id, originalIds))).orderBy(vouchers.id).for("update");
      check(originalRows.length === 2 && originalRows[0].voucherNumber === "RETAIL-SUP-4"
        && originalRows[1].voucherNumber === "RETAIL-SUP-5" && originalRows.every(row => !row.deletedAt),
        "original invoice identity changed");
      const journals = await tx.select().from(vouchers).where(and(eq(vouchers.companyId, companyId),
        inArray(vouchers.id, legacyIds))).for("update");
      check(journals.length === 3, "one of the three credits is missing");
      const journalById = new Map(journals.map(row => [row.id, row]));
      const remaining = targets.filter(target => !journalById.get(target.legacyVoucherId)?.deletedAt);
      const alreadyRetired = targets.filter(target => !!journalById.get(target.legacyVoucherId)?.deletedAt);
      for (const target of targets) {
        const journal = journalById.get(target.legacyVoucherId);
        check(journal && Number(journal.totalAmount) === 1
          && journal.voucherNumber === "RETAIL-SUP-DEL-" + target.deleteId + (journal.deletedAt ? "~DEL" + journal.id : ""),
          "credit identity changed: " + target.legacyVoucherId);
      }
      const totalsBefore = [3 - alreadyRetired.filter(t => t.receiptId === 4).length,
        3 - alreadyRetired.filter(t => t.receiptId === 5).length];
      check(Number(originalRows[0].totalAmount) === totalsBefore[0] &&
        Number(originalRows[1].totalAmount) === totalsBefore[1], "invoice totals changed");
      const payable = async () => {
        const [row] = await tx.select({
          total: sql<string>`COALESCE(SUM(${voucherEntries.creditAmount} - ${voucherEntries.debitAmount}), 0)`,
        }).from(voucherEntries).innerJoin(vouchers, and(eq(vouchers.id, voucherEntries.voucherId),
          eq(vouchers.companyId, voucherEntries.companyId))).where(and(
          eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), eq(vouchers.optional, false),
          eq(voucherEntries.supplierId, supplierId),
        ));
        return toMoney(row?.total ?? "0");
      };
      const payableBefore = await payable();
      const inventoryBefore = await retailInventoryReconciliationTx(tx, companyId);
      check(toMoney(inventoryBefore.difference).isZero(), "inventory is not reconciled before repair");
      for (const target of targets) {
        const [variant] = await tx.select().from(retailProductVariants).where(and(
          eq(retailProductVariants.companyId, companyId), eq(retailProductVariants.id, target.variantId),
        )).for("update");
        check(variant && !variant.active && variant.barcode === target.barcode, "deleted variant changed");
        const stocks = await tx.select().from(retailVariantInventory).where(and(
          eq(retailVariantInventory.companyId, companyId), eq(retailVariantInventory.variantId, target.variantId),
        )).for("update");
        check(stocks.length > 0 && stocks.every(row => toMoney(row.quantity).isZero()), "deleted item has stock");
        const sold = await tx.select({ id: retailPosSaleItems.id }).from(retailPosSaleItems).where(and(
          eq(retailPosSaleItems.companyId, companyId), eq(retailPosSaleItems.variantId, target.variantId),
        )).limit(1);
        check(!sold.length, "deleted item has a sale");
        const movements = await tx.select().from(retailStockMovements).where(and(
          eq(retailStockMovements.companyId, companyId), eq(retailStockMovements.variantId, target.variantId),
        )).orderBy(retailStockMovements.id).for("update");
        const [receive, deletion] = movements;
        check(movements.length === 2 && receive.id === target.receiveId && deletion.id === target.deleteMovementId
          && receive.referenceType === "supplier_purchase" && receive.referenceId === String(target.receiptId)
          && deletion.referenceType === "supplier_item_delete" && deletion.movementType === "supplier_item_delete"
          && deletion.referenceId === String(target.deleteId) && deletion.eventKey === "supplier-item-delete:" + target.receiveId
          && deletion.locationId === locationId && Number(deletion.quantityBefore) === 1
          && Number(deletion.quantityDelta) === -1 && Number(deletion.quantityAfter) === 0,
          "stock deletion evidence changed");
        const [operation] = await tx.select().from(retailStockOperations).where(and(
          eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, target.deleteId),
          eq(retailStockOperations.operationType, "supplier_item_delete"),
        )).for("update");
        check(operation && operation.referenceId === String(target.receiptId)
          && operation.idempotencyKey === "supplier-item-delete:" + target.receiveId,
          "deletion operation identity changed");
        const meta = operation.metadata;
        check(Number(meta.originalVoucherId) === target.originalVoucherId && Number(meta.operationId) === target.receiptId
          && Number(meta.variantId) === target.variantId && Number(meta.movementId) === target.receiveId
          && meta.barcode === target.barcode && Number(meta.supplierId) === supplierId
          && Number(meta.inventoryAccountId) === inventoryAccountId && Number(meta.locationId) === locationId
          && Number(meta.quantity) === 1 && Number(meta.amount) === 1 && Number(meta.baseAmount) === 1
          && meta.currency === "USD" && Number(meta.exchangeRate) === 1 && typeof meta.invoiceReference === "string",
          "original deletion snapshot changed");
        const [receipt] = await tx.select().from(retailStockOperations).where(and(
          eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, target.receiptId),
          eq(retailStockOperations.operationType, "supplier_purchase"),
        )).for("update");
        check(receipt && Number(receipt.metadata.voucherId) === target.originalVoucherId,
          "original receipt identity changed");
        const isRetired = !!journalById.get(target.legacyVoucherId)?.deletedAt;
        if (isRetired) {
          check(meta.consolidatedIntoOriginal === true && Number(meta.legacyVoucherId) === target.legacyVoucherId
            && Number(meta.voucherId) === target.originalVoucherId
            && Number(receive.metadata.removedFromPurchaseByOperationId) === target.deleteId,
            "retired credit lacks matching correction evidence");
          continue;
        }
        check(Number(meta.voucherId) === target.legacyVoucherId && Number(deletion.metadata.voucherId) === target.legacyVoucherId
          && !meta.consolidatedIntoOriginal && !receive.metadata.removedFromPurchaseByOperationId,
          "legacy deletion links changed");
        await reviseRetailPurchaseForRemovedItemTx(tx, {
          companyId, supplierId, locationId, inventoryAccountId,
          operationId: target.receiptId, originalVoucherId: target.originalVoucherId,
          variantId: target.variantId, barcode: target.barcode, movementId: target.receiveId,
          quantity: 1, invoiceReference: meta.invoiceReference, currency: "USD",
          exchangeRate: "1.000000", amount: "1.00", baseAmount: "1.00",
        }, target.deleteId, actor, target.legacyVoucherId);
        const link = { voucherId: target.originalVoucherId, legacyVoucherId: target.legacyVoucherId, consolidatedIntoOriginal: true };
        await tx.update(retailStockOperations).set({ metadata: { ...meta, ...link } }).where(and(
          eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, target.deleteId),
        ));
        await tx.update(retailStockMovements).set({ metadata: { ...deletion.metadata, ...link } }).where(and(
          eq(retailStockMovements.companyId, companyId), eq(retailStockMovements.id, target.deleteMovementId),
        ));
      }
      const inventoryAfter = await retailInventoryReconciliationTx(tx, companyId);
      const payableAfter = await payable();
      check(inventoryBefore.ledger === inventoryAfter.ledger && inventoryBefore.subLedger === inventoryAfter.subLedger
        && inventoryBefore.difference === inventoryAfter.difference && inventoryBefore.stockRows === inventoryAfter.stockRows,
        "inventory changed during consolidation");
      check(payableBefore.eq(payableAfter), "supplier payable changed during consolidation");
      const revised = await tx.select().from(vouchers).where(and(eq(vouchers.companyId, companyId),
        inArray(vouchers.id, originalIds))).orderBy(vouchers.id);
      check(Number(revised[0].totalAmount) === 2 && Number(revised[1].totalAmount) === 1, "final invoices are not $2 and $1");
      const retired = await tx.select().from(vouchers).where(and(eq(vouchers.companyId, companyId), inArray(vouchers.id, legacyIds)));
      check(retired.every(row => row.deletedAt && row.voucherNumber.endsWith("~DEL" + row.id)), "not every credit was retired");
      const report = {
        status: apply ? "applied" : "preview (rolled back)", originalVoucherIds: originalIds,
        totalsBefore, totalsAfter: [2, 1], retiredVoucherIds: remaining.map(row => row.legacyVoucherId),
        supplierPayableBefore: payableBefore.toFixed(2), supplierPayableAfter: payableAfter.toFixed(2),
        inventoryBefore, inventoryAfter,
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
