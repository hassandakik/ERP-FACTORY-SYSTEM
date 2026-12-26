// Extracted from ./rawStockAdjRoutes.ts to keep that module under the source-size cap.
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { parseId } from "../../../lib/parseId";
import { sendHttpError } from "../../../lib/httpHandlers";
import { withFactoryValuationEventTx } from "../../../services/factory/factoryStockValueEvents";
import { logger } from "../../../lib/logger";
import type { Express, Request, Response } from "express";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { deleteAdjustmentInput } from "./rawStockWriteRouteSchemas";
import {
  factoryContainers,
  factoryDaybookEntries,
  factoryRawMaterialAdjustments,
  factoryRawStock,
  vouchers,
} from "@shared/schema";
import { and, desc, eq, ilike, isNull, sql } from "drizzle-orm";
import { toMoney } from "../../../lib/money";
import {
  retireVouchersTx,
  sessionRetirementActor,
} from "../../../services/accounting/voucher-retirement/voucherRetirement";
import { ZERO } from "./registerRawStockAdjustmentReadRoutes";
import { registerRawStockAdjustmentCreateRoute } from "./registerRawStockAdjustmentCreateRoute";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerRawStockAdjustmentDeleteRoute(app: Express) {
  registerRawStockAdjustmentCreateRoute(app);

  // DELETE a specific adjustment
  app.delete(
    "/api/factory/raw-stock/adjustments/:id",
    requireAuth,
    validateRequest(deleteAdjustmentInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const id = parseId(req.params.id);
        if (id === null) return res.status(400).json({ message: "Invalid id" });
        if (isNaN(id)) return res.status(400).json({ message: "Invalid id" });

        // Fetch the adjustment to know whether it has linked accounting
        const [adj] = await db
          .select()
          .from(factoryRawMaterialAdjustments)
          .where(
            and(
              eq(factoryRawMaterialAdjustments.id, id),
              eq(factoryRawMaterialAdjustments.companyId, companyId),
              isNull(factoryRawMaterialAdjustments.deletedAt)
            )
          )
          .limit(1);
        if (!adj) return res.status(404).json({ message: "Adjustment not found" });

        if (adj.type === "DEDUCT" && adj.supplierId) {
          // For DEDUCT: restore receivedKg on the supplier's raw stock rows (LIFO — newest first),
          // then hard-delete the record so it no longer appears in the list.
          const stockRows = await db
            .select({ id: factoryRawStock.id, receivedKg: factoryRawStock.receivedKg })
            .from(factoryRawStock)
            .innerJoin(factoryContainers, eq(factoryRawStock.containerId, factoryContainers.id))
            .where(
              and(
                eq(factoryRawStock.companyId, companyId),
                eq(factoryContainers.supplierId, adj.supplierId),
                sql`${factoryContainers.status} != 'DELETED'`
              )
            )
            .orderBy(desc(factoryRawStock.offloadedAt));

          // Wave 11: restoring a deduction reverses its write-off (WASTE) in the
          // daily factory stock journal.
          await db.transaction((tx) =>
            withFactoryValuationEventTx(
              tx,
              companyId,
              "WASTE",
              { sourceType: "factory-raw-deduct-restore", sourceId: id },
              async () => {
                let remaining = toMoney(adj.kg);
                for (const row of stockRows) {
                  if (remaining.lte("0.001")) break;
                  const received = toMoney(row.receivedKg);
                  // Add back all remaining to this row (newest first)
                  await tx
                    .update(factoryRawStock)
                    .set({ receivedKg: received.plus(remaining).toFixed(3) })
                    .where(eq(factoryRawStock.id, row.id));
                  remaining = ZERO;
                }
                // Hard-delete the DEDUCT record
                await tx
                  .delete(factoryRawMaterialAdjustments)
                  .where(
                    and(
                      eq(factoryRawMaterialAdjustments.id, id),
                      eq(factoryRawMaterialAdjustments.companyId, companyId)
                    )
                  );
              }
            )
          );
        } else {
          // For ADD / REMOVE: soft-delete + clean up linked daybook entries and vouchers
          await db.transaction(async (tx) => {
            await tx
              .update(factoryRawMaterialAdjustments)
              .set({ deletedAt: new Date() })
              .where(
                and(eq(factoryRawMaterialAdjustments.id, id), eq(factoryRawMaterialAdjustments.companyId, companyId))
              );

            // Delete linked OFFLOAD_RAW_STOCK daybook entry (referenceId = adjustment id)
            await tx
              .delete(factoryDaybookEntries)
              .where(
                and(
                  eq(factoryDaybookEntries.companyId, companyId),
                  eq(factoryDaybookEntries.txType, "OFFLOAD_RAW_STOCK"),
                  eq(factoryDaybookEntries.referenceId, id)
                )
              );

            // Delete linked voucher (pattern: FACTORY-MANUAL-{id}-*)
            const linkedVouchers = await tx
              .select({ id: vouchers.id })
              .from(vouchers)
              .where(
                and(
                  eq(vouchers.companyId, companyId),
                  eq(vouchers.sourceModule, "FACTORY"),
                  ilike(vouchers.voucherNumber, `FACTORY-MANUAL-${id}-%`)
                )
              );
            if (linkedVouchers.length > 0) {
              const vIds = linkedVouchers.map((v) => v.id);
              // Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted.
              await retireVouchersTx(tx, {
                companyId,
                voucherIds: vIds,
                reason: "factory-raw-stock-adjustment-delete",
                actor: sessionRetirementActor(req),
              });
            }
          });
        }

        res.json({ success: true });
      } catch (error: unknown) {
        logger.error("Error deleting raw stock adjustment:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
