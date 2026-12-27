// Extracted from ./erpSupplierReturnCommitRoutes.ts
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { resultRows } from "../../lib/queryResult";
import { adjustInventory } from "../../inventoryHelper";
import { getOrCreateInventoryControlAccount } from "../../services/accounting/inventoryControlAccount";
import { ledgerAccountByCodeTx } from "../../services/accounting/perpetualInventory/linkedJournal";
import { postFactoryVoucherTx } from "../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { createDatabaseStockMovementAdapter } from "../../services/inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../../services/inventory/stockMovementIntegrityService";
import {
  calculateSupplierReturnFinancials,
  reconcileSupplierReturnBatch,
  type SupplierReturnFinancials,
} from "./erpSupplierReturnFinancials";
import { ReturnError, type Candidate } from "../../services/debug/erpSupplierReturnCandidates";
import type { Request } from "express";
import type { DbTransaction } from "../../db";
import type { readSupplierReturnCommitRequest } from "./readSupplierReturnCommitRequest";
import { defined } from "@shared/defined";

const movementAdapter = createDatabaseStockMovementAdapter();

/**
 * The return journal: debit the supplier, credit inventory, and post any gap
 * between the two to the landed-cost variance account.
 */
function supplierReturnVoucherLines(input: {
  supplierId: number;
  financials: { supplierCredit: Decimal; inventoryValue: Decimal; varianceDebit: Decimal; varianceCredit: Decimal };
  inventoryAccountId: number;
  varianceAccountId: number;
  note: string;
}): Parameters<typeof postFactoryVoucherTx>[1]["lines"] {
  const { supplierId, inventoryAccountId, varianceAccountId, note } = input;
  const { supplierCredit, inventoryValue, varianceDebit, varianceCredit } = input.financials;
  return [
    {
      supplierId,
      debit: supplierCredit,
      narration: `Supplier credit: ${note}`,
    },
    {
      ledgerAccountId: inventoryAccountId,
      credit: inventoryValue,
      narration: `Inventory shipped back: ${note}`,
    },
    ...(varianceDebit.gt(0)
      ? [
          {
            ledgerAccountId: varianceAccountId,
            debit: varianceDebit,
            narration: "Inventory relief above supplier purchase credit",
          },
        ]
      : []),
    ...(varianceCredit.gt(0)
      ? [
          {
            ledgerAccountId: varianceAccountId,
            credit: varianceCredit,
            narration: "Supplier purchase credit above inventory relief",
          },
        ]
      : []),
  ];
}

export async function postSupplierReturnCommit({
  companyId,
  body,
  tx,
  req,
  matched,
  parsedReturnDay,
  requestedTotal,
}: ReturnCommitContext) {
  const returnDate = defined(body.returnDate, "validated return date");
  const [batch] = resultRows<{ id: number }>(
    await tx.execute(sql`
          INSERT INTO erp_supplier_return_batches
            (company_id,request_key,return_date,file_name,reason,created_by_user_id,created_by_name)
          VALUES (${companyId},${defined(body.requestKey, "validated request key")},${returnDate},${String(body.fileName ?? "").slice(0, 250)},
            ${String(body.reason ?? "").slice(0, 1000)},${String(req.session.userId ?? "")},${String(req.session.username ?? "")})
          RETURNING id
        `)
  );
  if (!batch) throw new ReturnError(500, "RETURN_BATCH_AUDIT_FAILED", "Could not record supplier return batch");
  const inventoryAccount = await getOrCreateInventoryControlAccount(tx, companyId);
  const varianceAccountId = await ledgerAccountByCodeTx(
    tx,
    companyId,
    "SUPPLIER_RETURN_COST_VARIANCE",
    "Supplier Return Landed-Cost Variance",
    "Indirect Expense"
  );
  let totalQty = new Decimal(0),
    totalSupplier = new Decimal(0),
    totalInventory = new Decimal(0);
  const postedFinancials: Array<{ quantity: string; financials: SupplierReturnFinancials }> = [];
  const returnLineIds = new Map<number, number>();
  for (const { source, qty } of matched) {
    const [stock] = resultRows<{ quantity: string; total_value: string }>(
      await tx.execute(sql`
            SELECT quantity::text AS quantity,total_value::text AS total_value FROM inventory
             WHERE company_id=${companyId} AND location_id=${source.locationId}
               AND stock_item_id=${source.stockItemId} FOR UPDATE
          `)
    );
    if (!stock) throw new ReturnError(409, "RETURN_STOCK_ROW_MISSING", "Stock row disappeared during supplier return");
    const currentCost = new Decimal(stock.quantity).gt(0)
      ? Decimal.max(new Decimal(stock.total_value).div(stock.quantity), 0)
      : new Decimal(0);
    const [returnLine] = resultRows<{ id: number }>(
      await tx.execute(sql`
            INSERT INTO erp_supplier_return_lines
              (batch_id,company_id,offload_item_id,offload_id,container_id,supplier_id,
               stock_item_id,location_id,article_code,item_name,quantity,supplier_credit_usd,inventory_reduction_usd)
            VALUES (${batch.id},${companyId},${source.offloadItemId},${source.offloadId},${source.containerId},
              ${defined(source.supplierId, "matched source supplier")},${source.stockItemId},${source.locationId},${source.code},${source.name},
              ${qty.toFixed(3)},0,0)
            RETURNING id
          `)
    );
    if (!returnLine) throw new ReturnError(500, "RETURN_LINE_AUDIT_FAILED", "Could not record supplier return line");
    returnLineIds.set(source.offloadItemId, returnLine.id);
    await postStockMovementTx(
      tx,
      {
        companyId,
        stockItemId: source.stockItemId,
        kind: "issue",
        quantity: qty.toFixed(3),
        unitCost: currentCost.toFixed(7),
        allowNegativeStock: true,
        fromLocationId: source.locationId,
        occurredAt: parsedReturnDay.toISOString(),
        source: {
          sourceType: "erp-supplier-return",
          sourceId: String(returnLine.id),
          idempotencyKey: `erp-supplier-return:${companyId}:${returnLine.id}`,
        },
      },
      movementAdapter
    );
    const moved = await adjustInventory(
      tx,
      source.locationId,
      source.stockItemId,
      qty.neg().toNumber(),
      companyId,
      undefined,
      "Supplier Return",
      returnLine.id
    );
    // The canonical issue is the audit record, but only adjustInventory
    // changes the actual stock row. Its persisted 2dp value delta is the
    // single source for the credit to the inventory control account.
    let financials: SupplierReturnFinancials;
    try {
      financials = calculateSupplierReturnFinancials({
        quantity: qty.toFixed(3),
        purchaseRate: source.unitPurchaseCost,
        inventoryValueDelta: moved.valueDelta,
        previousQuantity: moved.previousQuantity,
        newQuantity: moved.newQuantity,
        previousTotalValue: moved.previousTotalValue,
        newTotalValue: moved.newTotalValue,
      });
    } catch (error) {
      throw new ReturnError(
        409,
        "RETURN_FINANCIAL_RECONCILIATION_FAILED",
        `Cannot reconcile return for ${source.code}: ${(error as Error).message}`
      );
    }
    const inventoryValue = new Decimal(financials.inventoryCredit);
    const supplierCredit = new Decimal(financials.supplierDebit);
    const varianceDebit = new Decimal(financials.varianceDebit);
    const varianceCredit = new Decimal(financials.varianceCredit);
    const note = `Supplier return ${source.code} x ${qty.toFixed(3)} from ${source.containerNumber} (offload #${source.offloadId})`;
    const voucher = await postFactoryVoucherTx(tx, {
      companyId,
      voucherType: "Journal",
      voucherDate: returnDate,
      description: note,
      sourceModule: "ERP",
      source: { sourceType: "erp-supplier-return", sourceId: String(returnLine.id) },
      voucherNumber: `SUP-RETURN-${companyId}-${returnLine.id}`,
      lines: supplierReturnVoucherLines({
        supplierId: defined(source.supplierId, "matched source supplier"),
        financials: { supplierCredit, inventoryValue, varianceDebit, varianceCredit },
        inventoryAccountId: inventoryAccount.id,
        varianceAccountId,
        note,
      }),
    });
    await tx.execute(sql`
            UPDATE erp_supplier_return_lines
               SET supplier_credit_usd=${supplierCredit.toFixed(2)},
                   inventory_reduction_usd=${inventoryValue.toFixed(2)},
                   voucher_id=${voucher.voucher.id},
                   source_purchase_rate=${new Decimal(source.unitPurchaseCost).toFixed(7)}
             WHERE id=${returnLine.id} AND company_id=${companyId}
          `);
    totalQty = totalQty.add(qty);
    totalSupplier = totalSupplier.add(supplierCredit);
    totalInventory = totalInventory.add(inventoryValue);
    postedFinancials.push({ quantity: qty.toFixed(3), financials });
  }
  // Preserve each original workbook-row allocation without multiplying the
  // source-level financial postings when the same offload occurs in several rows.
  const applyRequestedRows = async () => {
    if (body.requestedRows) {
      for (let index = 0; index < body.requestedRows.length; index++) {
        const requested = body.requestedRows[index];
        for (const allocation of requested.allocations) {
          const returnLineId = returnLineIds.get(allocation.offloadItemId);
          if (!returnLineId)
            throw new ReturnError(
              409,
              "RETURN_ALLOCATION_AUDIT_MISSING",
              "An allocated container has no committed source return line"
            );
          await tx.execute(sql`
                INSERT INTO erp_supplier_return_allocation_rows
                  (company_id,batch_id,return_line_id,input_row,requested_article_code,
                   requested_quantity,allocated_quantity)
                VALUES (${companyId},${batch.id},${returnLineId},${index + 2},
                  ${requested.code.trim()},${requested.quantity},${allocation.quantity})
              `);
        }
      }
    }
    const reconciled = reconcileSupplierReturnBatch(postedFinancials);
    if (
      !totalQty.eq(reconciled.totalQuantity) ||
      !totalSupplier.eq(reconciled.supplierDebit) ||
      !totalInventory.eq(reconciled.inventoryCredit)
    ) {
      throw new ReturnError(
        409,
        "RETURN_BATCH_RECONCILIATION_FAILED",
        "Supplier return inventory, supplier and audit totals are not reconciled"
      );
    }
    if (requestedTotal !== null && !totalQty.eq(requestedTotal))
      throw new ReturnError(
        409,
        "RETURN_TOTAL_MISMATCH",
        "Posted quantity does not equal the original requested return quantity"
      );
    await tx.execute(sql`
          UPDATE erp_supplier_return_batches
             SET total_quantity=${totalQty.toFixed(3)},
                 supplier_credit_usd=${totalSupplier.toFixed(2)},
                 inventory_reduction_usd=${totalInventory.toFixed(2)}
           WHERE id=${batch.id} AND company_id=${companyId}
        `);
    return {
      id: batch.id,
      replayed: false,
      totalQty: totalQty.toFixed(3),
      supplierCreditUsd: totalSupplier.toFixed(2),
      inventoryReductionUsd: totalInventory.toFixed(2),
    };
  };
  return await applyRequestedRows();
}

type ReturnCommitContext = Pick<Awaited<ReturnType<typeof readSupplierReturnCommitRequest>>, "companyId" | "body"> & {
  tx: DbTransaction;
  req: Request;
  matched: Array<{ source: Candidate; qty: Decimal }>;
  parsedReturnDay: Date;
  requestedTotal: string | null;
};
