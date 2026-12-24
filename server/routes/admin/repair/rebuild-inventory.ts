/**
 * adminRepairRoutes: AdminRebuildInventory endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import {
  divideInventoryValues,
  inventoryMoney,
  inventoryQuantity,
  inventoryUnitCost,
  multiplyInventoryValues,
  toInventoryDecimal,
} from "../../../lib/inventoryMath";
import { db } from "../../../db";
import { requireAuth, requireRole } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import {
  assertNoInventoryCutoverTx,
  sendInventoryCutoverRefusal,
} from "../../../services/accounting/perpetualInventory/cutoverRefusal";
import {
  inventory,
  stockTransferVouchers,
  stockTransferItems,
  stockAdjustmentVouchers,
  stockAdjustmentItems,
  containers,
  containerOffloads,
  containerOffloadItems,
  purchaseOrders,
  poLineItems,
  vouchers,
  salesItems,
  creditNoteItems,
} from "@shared/schema";
import { eq, and, or, isNull, isNotNull } from "drizzle-orm";
import {
  createExpectedInventory,
  enrichInventoryDiscrepancies,
  findInventoryDiscrepancies,
  fixStaleTransferFlags,
  rebuildInventoryInput,
} from "./rebuild-inventoryHelpers";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerAdminRebuildInventoryRoutes(app: Express) {
  app.post(
    "/api/admin/rebuild-inventory",
    requireAuth,
    requireRole("Admin"),
    validateRequest(rebuildInventoryInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const { dryRun = true } = req.body;
        // Wave 11: applying the rebuild rewrites stock with no journal, so it is
        // refused after the company's perpetual-inventory cut-over (the dry run
        // stays available: it only reads).
        if (!dryRun) await assertNoInventoryCutoverTx(db, companyId, "rebuild-inventory");

        const { staleOptionalTrue, staleNonOptionalFalse, staleFlagsTotalCount } = await fixStaleTransferFlags(
          companyId,
          dryRun
        );

        const { expectedInv, addToExpected } = createExpectedInventory();

        const allOffloads = await db
          .select({
            offloadId: containerOffloads.id,
            locationId: containerOffloads.locationId,
            containerId: containerOffloads.containerId,
          })
          .from(containerOffloads)
          .innerJoin(containers, eq(containers.id, containerOffloads.containerId))
          .where(eq(containers.companyId, companyId));

        const applyOffloads = async () => {
          for (const offload of allOffloads) {
            const offloadItems = await db
              .select()
              .from(containerOffloadItems)
              .where(eq(containerOffloadItems.offloadId, offload.offloadId));

            if (offloadItems.length > 0) {
              const applyOffloadItems = () => {
                for (const item of offloadItems) {
                  const qty = toInventoryDecimal(item.quantity);
                  if (!qty.isZero()) addToExpected(offload.locationId, item.stockItemId, qty, item.totalValue);
                }
              };
              applyOffloadItems();
              continue;
            }
            const pos = await db
              .select()
              .from(purchaseOrders)
              .where(eq(purchaseOrders.containerId, offload.containerId));
            for (const po of pos) {
              const lineItems = await db.select().from(poLineItems).where(eq(poLineItems.poId, po.id));
              for (const li of lineItems) {
                const qty = toInventoryDecimal(li.quantity);
                if (!qty.isZero()) addToExpected(offload.locationId, li.stockItemId, qty, li.lineTotal);
              }
            }
          }
        };
        await applyOffloads();

        const activeTransfers = await db
          .select({
            stId: stockTransferVouchers.id,
            sourceLocationId: stockTransferVouchers.sourceLocationId,
            destinationLocationId: stockTransferVouchers.destinationLocationId,
          })
          .from(stockTransferVouchers)
          .innerJoin(vouchers, eq(vouchers.id, stockTransferVouchers.voucherId))
          .where(and(eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), eq(vouchers.optional, false)));

        const applyTransfers = async () => {
          for (const transfer of activeTransfers) {
            const items = await db
              .select()
              .from(stockTransferItems)
              .where(eq(stockTransferItems.transferId, transfer.stId));
            for (const item of items) {
              const qty = toInventoryDecimal(item.quantity);
              if (qty.isZero()) continue;
              const value = multiplyInventoryValues(qty, item.rate);
              const srcLoc = item.sourceLocationId || transfer.sourceLocationId;
              if (srcLoc) addToExpected(srcLoc, item.stockItemId, qty.negated(), value.negated());
              addToExpected(transfer.destinationLocationId, item.stockItemId, qty, value);
            }
          }
        };
        await applyTransfers();

        const activeAdjustments = await db
          .select({
            adjId: stockAdjustmentVouchers.id,
            locationId: stockAdjustmentVouchers.locationId,
            adjustmentType: stockAdjustmentVouchers.adjustmentType,
          })
          .from(stockAdjustmentVouchers)
          .innerJoin(vouchers, eq(vouchers.id, stockAdjustmentVouchers.voucherId))
          .where(and(eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), eq(vouchers.optional, false)));

        const applyAdjustments = async () => {
          for (const adj of activeAdjustments) {
            const items = await db
              .select()
              .from(stockAdjustmentItems)
              .where(eq(stockAdjustmentItems.adjustmentId, adj.adjId));
            for (const item of items) {
              let qty = toInventoryDecimal(item.quantity);
              if (adj.adjustmentType === "Consumption") qty = qty.abs().negated();
              else if (adj.adjustmentType === "Production") qty = qty.abs();
              if (!qty.isZero())
                addToExpected(adj.locationId, item.stockItemId, qty, multiplyInventoryValues(qty, item.rate));
            }
          }
        };
        await applyAdjustments();

        const activeSalesVouchers = await db
          .select({ vId: vouchers.id, locationId: vouchers.locationId })
          .from(vouchers)
          .where(
            and(
              eq(vouchers.companyId, companyId),
              eq(vouchers.voucherType, "Sales"),
              isNull(vouchers.deletedAt),
              eq(vouchers.optional, false),
              isNotNull(vouchers.locationId)
            )
          );

        for (const sale of activeSalesVouchers) {
          if (!sale.locationId) continue;
          const items = await db.select().from(salesItems).where(eq(salesItems.voucherId, sale.vId));
          for (const item of items) {
            const qty = toInventoryDecimal(item.quantity);
            if (!qty.isZero()) {
              addToExpected(
                sale.locationId,
                item.stockItemId,
                qty.negated(),
                multiplyInventoryValues(qty, item.costPrice).negated()
              );
            }
          }
        }

        const activeCreditDebitVouchers = await db
          .select({ vId: vouchers.id, voucherType: vouchers.voucherType })
          .from(vouchers)
          .where(
            and(
              eq(vouchers.companyId, companyId),
              or(eq(vouchers.voucherType, "Credit Note"), eq(vouchers.voucherType, "Debit Note")),
              isNull(vouchers.deletedAt),
              eq(vouchers.optional, false)
            )
          );

        const applyCreditDebitNotes = async () => {
          for (const note of activeCreditDebitVouchers) {
            const items = await db.select().from(creditNoteItems).where(eq(creditNoteItems.voucherId, note.vId));
            for (const item of items) {
              const qty = toInventoryDecimal(item.quantity);
              if (qty.isZero()) continue;
              const value = multiplyInventoryValues(qty, item.inventoryCost || item.rate);
              if (note.voucherType === "Credit Note") addToExpected(item.locationId, item.stockItemId, qty, value);
              else addToExpected(item.locationId, item.stockItemId, qty.negated(), value.negated());
            }
          }
        };
        await applyCreditDebitNotes();

        const { currentInventory, currentMap, discrepancies } = await findInventoryDiscrepancies(
          companyId,
          expectedInv
        );

        let fixesApplied = 0;
        if (!dryRun && discrepancies.length > 0) {
          await db.transaction(async (tx) => {
            for (const d of discrepancies) {
              const key = `${d.locationId}-${d.stockItemId}`;
              const current = currentMap.get(key);
              const avgRate = divideInventoryValues(d.expectedValue, d.expectedQty);
              const values = {
                quantity: inventoryQuantity(d.expectedQty),
                totalValue: inventoryMoney(d.expectedValue),
                averageRate: inventoryUnitCost(avgRate),
                lastUpdated: new Date(),
              };

              if (current && current.id) {
                await tx.update(inventory).set(values).where(eq(inventory.id, current.id));
              } else {
                await tx.insert(inventory).values({
                  companyId,
                  locationId: d.locationId,
                  stockItemId: d.stockItemId,
                  ...values,
                });
              }
              fixesApplied++;
            }
          });
        }

        const enrichedDiscrepancies = await enrichInventoryDiscrepancies(companyId, discrepancies);

        const sendRebuildSummary = () => {
          res.json({
            success: true,
            dryRun,
            staleFlagsFound: staleFlagsTotalCount,
            staleFlagsFixed: dryRun ? 0 : staleFlagsTotalCount,
            staleFlagDetails: {
              optionalWithAppliedTrue: staleOptionalTrue.length,
              nonOptionalWithAppliedFalse: staleNonOptionalFalse.length,
            },
            totalInventoryRecords: currentInventory.length,
            discrepanciesFound: discrepancies.length,
            fixesApplied,
            discrepancies: enrichedDiscrepancies,
            warnings: [
              "Quick adjustments (manual add/subtract) are not backed by vouchers and cannot be replayed. They may appear as discrepancies.",
            ],
          });
        };
        sendRebuildSummary();
      } catch (error: unknown) {
        if (sendInventoryCutoverRefusal(res, error)) return;
        logger.error("Rebuild inventory error:", { error });
        sendHttpError(res, error);
      }
    }
  );
}
