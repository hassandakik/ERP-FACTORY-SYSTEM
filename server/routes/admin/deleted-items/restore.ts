/**
 * deletedItemsRoutes: DeletedItemsRestore endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage, errorStatus } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { toMoney } from "../../../lib/money";
import { firstRow } from "../../../lib/queryResult";
import { PRIORITY_SCAN_LOCK_NAMESPACE } from "../../factory/customer-orders/priority-scan-queue/priorityScanQueue";
import { requireAuth, requireNonPOS } from "../../../auth";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import {
  factoryCategories,
  factoryBaleProducts,
  factoryContainers,
  factoryRawStock,
  factoryRawMaterialAdjustments,
  factoryBales,
  customerProformas,
  customerOrders,
  stockItems,
  stockGroups,
  bankAccounts,
  customers,
  locations,
  employees,
  ledgerAccounts,
} from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { syncContainerCommissionJournalTx } from "../../../services/factory/containerCommissionJournal";
import { MixLifecycleRefusal } from "../../../services/factory/mixLifecycle";
import { restoreDeletedVoucher } from "./restoreDeletedVoucher";
import { restoreDeletedMixBatch } from "./restoreDeletedMixBatch";

const restoreInput = {
  // The handler parses the id itself (parseInt + isNaN).
  params: z.strictObject({ type: stringParam, id: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function registerDeletedItemsRestoreRoutes(app: Express) {
  // Restore a deleted item
  app.post(
    "/api/deleted-items/:type/:id/restore",
    requireAuth,
    requireNonPOS,
    validateRequest(restoreInput),
    async (req, res) => {
      try {
        const { type, id } = req.params;
        const itemId = parseInt(id);
        if (isNaN(itemId)) {
          return res.status(400).json({ message: "Invalid item ID" });
        }

        const companyId = req.session.currentCompanyId;
        if (!companyId) {
          return res.status(400).json({ message: "No company selected" });
        }

        switch (type) {
          case "voucher": {
            const deletedVoucherResult = await restoreDeletedVoucher(req, res, itemId, companyId, type);
            if (deletedVoucherResult.done) return deletedVoucherResult.value;
            break;
          }
          // === Wave 1 restores ===
          case "factoryCategory":
            await db
              .update(factoryCategories)
              .set({ deletedAt: null, isActive: true, updatedAt: new Date() })
              .where(and(eq(factoryCategories.id, itemId), eq(factoryCategories.companyId, companyId)));
            break;
          case "factoryBaleProduct":
            await db
              .update(factoryBaleProducts)
              .set({ deletedAt: null, active: true, updatedAt: new Date() })
              .where(and(eq(factoryBaleProducts.id, itemId), eq(factoryBaleProducts.companyId, companyId)));
            break;
          case "factoryContainer":
            await db
              .update(factoryContainers)
              .set({ deletedAt: null, updatedAt: new Date() })
              .where(and(eq(factoryContainers.id, itemId), eq(factoryContainers.companyId, companyId)));
            break;
          case "factoryRawStock":
            // Wave 14: a commission held on the row comes back into the ledger
            // (FACTORY-COMM-{container}) in the same transaction.
            await db.transaction(async (tx) => {
              const [restored] = await tx
                .update(factoryRawStock)
                .set({ deletedAt: null })
                .where(and(eq(factoryRawStock.id, itemId), eq(factoryRawStock.companyId, companyId)))
                .returning({ containerId: factoryRawStock.containerId, commission: factoryRawStock.commissionAmount });
              if (restored && !toMoney(restored.commission ?? 0).isZero()) {
                await syncContainerCommissionJournalTx(tx, companyId, restored.containerId);
              }
            });
            break;
          case "factoryRawMaterialAdjustment":
            await db
              .update(factoryRawMaterialAdjustments)
              .set({ deletedAt: null })
              .where(
                and(
                  eq(factoryRawMaterialAdjustments.id, itemId),
                  eq(factoryRawMaterialAdjustments.companyId, companyId)
                )
              );
            break;
          case "factoryMixBatch": {
            const deletedMixBatchResult = await restoreDeletedMixBatch(itemId, companyId, res);
            if (deletedMixBatchResult.done) return deletedMixBatchResult.value;
            break;
          }
          case "factoryBale": {
            const result = await db.transaction(async (tx) => {
              await tx.execute(sql`SELECT pg_advisory_xact_lock(${PRIORITY_SCAN_LOCK_NAMESPACE}, ${companyId})`);
              const [bale] = await tx
                .select({
                  id: factoryBales.id,
                  deletedAt: factoryBales.deletedAt,
                })
                .from(factoryBales)
                .where(and(eq(factoryBales.companyId, companyId), eq(factoryBales.id, itemId)))
                .limit(1);
              if (!bale) return "missing";
              if (!bale.deletedAt) return "already-active";

              // Physical stock removals have already debited ERP inventory and
              // appended canonical journal evidence. Simply clearing deletedAt
              // would create a bale without inventory. It needs a controlled
              // re-entry with a new receipt and audit workflow instead.
              const removal =
                firstRow(
                  await tx.execute(sql`
              SELECT id FROM factory_physical_bale_deletions
               WHERE company_id = ${companyId} AND bale_id = ${itemId}
               LIMIT 1
            `)
                ) ||
                firstRow(
                  await tx.execute(sql`
              SELECT id FROM canonical_stock_movements
               WHERE company_id = ${companyId}
                 AND source_type = 'factory_bale_removal'
                 AND source_id = ${String(itemId)}
               LIMIT 1
            `)
                );
              if (removal) return "requires-reentry";
              await tx
                .update(factoryBales)
                .set({ deletedAt: null, status: "IN_STOCK", updatedAt: new Date() })
                .where(and(eq(factoryBales.id, itemId), eq(factoryBales.companyId, companyId)));
              return "restored";
            });
            if (result === "missing") return res.status(404).json({ message: "Bale not found" });
            if (result === "already-active") return res.status(409).json({ message: "Bale is not deleted" });
            if (result === "requires-reentry") {
              return res.status(409).json({
                message:
                  "This bale has a recorded physical deletion. Use a controlled stock re-entry; restoring its status alone would create phantom inventory or undo the deletion audit.",
              });
            }
            break;
          }
          case "customerProforma":
            await db
              .update(customerProformas)
              .set({ deletedAt: null, isActive: true, updatedAt: new Date() })
              .where(and(eq(customerProformas.id, itemId), eq(customerProformas.companyId, companyId)));
            break;
          default:
            if (!(await restoreCompanyRecord(type, companyId, itemId)))
              return res.status(400).json({ message: "Invalid item type" });
        }

        res.json({ message: `${type} restored successfully` });
      } catch (error: unknown) {
        if (error instanceof MixLifecycleRefusal) {
          return res.status(error.statusCode).json({ code: error.code, message: error.message });
        }
        res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
      }
    }
  );
}

async function restoreCompanyRecord(type: string, companyId: number, itemId: number) {
  switch (type) {
    case "ledgerAccount":
      await db
        .update(ledgerAccounts)
        .set({ deletedAt: null, active: true })
        .where(and(eq(ledgerAccounts.id, itemId), eq(ledgerAccounts.companyId, companyId)));
      break;
    case "employee":
      await db
        .update(employees)
        .set({ deletedAt: null, active: true })
        .where(and(eq(employees.id, itemId), eq(employees.companyId, companyId)));
      break;
    case "customer":
      await db
        .update(customers)
        .set({ deletedAt: null, active: true })
        .where(and(eq(customers.id, itemId), eq(customers.companyId, companyId)));
      break;
    case "supplier":
      // Wave 18 (B): the active company's supplier only.
      await db
        .update(companyScopedSuppliers)
        .set({ deletedAt: null, active: true })
        .where(and(eq(companyScopedSuppliers.id, itemId), eq(companyScopedSuppliers.companyId, companyId)));
      break;
    case "bankAccount":
      await db
        .update(bankAccounts)
        .set({ deletedAt: null, active: true })
        .where(and(eq(bankAccounts.id, itemId), eq(bankAccounts.companyId, companyId)));
      break;
    case "customerOrder":
      await db
        .update(customerOrders)
        .set({ deletedAt: null, updatedAt: new Date() })
        .where(and(eq(customerOrders.id, itemId), eq(customerOrders.companyId, companyId)));
      break;

    default:
      return restoreInventoryRecord(type, companyId, itemId);
  }
  return true;
}

async function restoreInventoryRecord(type: string, companyId: number, itemId: number) {
  switch (type) {
    case "location":
      await db
        .update(locations)
        .set({ deletedAt: null, active: true })
        .where(and(eq(locations.id, itemId), eq(locations.companyId, companyId)));
      break;
    case "stockItem":
      await db
        .update(stockItems)
        .set({ deletedAt: null, active: true })
        .where(and(eq(stockItems.id, itemId), eq(stockItems.companyId, companyId)));
      break;
    case "stockGroup":
      await db
        .update(stockGroups)
        .set({ deletedAt: null, active: true })
        .where(and(eq(stockGroups.id, itemId), eq(stockGroups.companyId, companyId)));
      break;

    default:
      return false;
  }
  return true;
}
