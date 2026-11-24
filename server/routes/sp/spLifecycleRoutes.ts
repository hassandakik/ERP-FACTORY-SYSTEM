import { releaseDebtEnglish } from "../../i18n/finalCloseoutEnglish";
import type { Express, Request, Response } from "express";
import { and, eq, sql } from "drizzle-orm";
import { spSaleLines, spSales, spStockMovements, voucherEntries } from "@shared/schema";
import { requireAuth, requireRole } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { adjustSpInventoryAtomic, respondToSpInventoryIntegrityError } from "../../services/sp/spInventoryIntegrity";
import {
  appendSpLifecycleNote,
  assertSpSaleReversible,
  normalizeSpLifecycleReason,
  respondToSpLifecycleError,
  restoredSpLotQuantity,
  SpLifecycleError,
} from "../../services/sp/spLifecyclePolicy";
import { SP_RELEASE_CURRENCY, SP_RELEASE_EXCHANGE_RATE } from "../../services/sp/spReleasePolicy";
import { mirroredUsdLines, postFactoryPartyLineVoucherTx } from "../../services/factory/factoryVoucherPosting";
import { requireSpCompany } from "./spHelpers";
import { firstRow } from "../../lib/queryResult";
import { z } from "zod";
import { idParams, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import { spWriteFields } from "./spRequestSchemas";
import { registerSpContainerCancelRoutes, lifecycleDate } from "./registerSpContainerCancelRoutes";

const reverseSaleInput = {
  params: idParams,
  body: z.strictObject({ ...spWriteFields, reversalDate: z.string().nullable().optional() }),
} satisfies RequestSchemas;

export function registerSpLifecycleRoutes(app: Express) {
  app.post(
    "/api/sp/sales/:id/reverse",
    requireAuth,
    requireRole("Admin"),
    validateRequest(reverseSaleInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = await requireSpCompany(req, res);
        if (!companyId) return;

        const saleId = validatedInput(req, reverseSaleInput).params.id;

        const reason = normalizeSpLifecycleReason(req.body?.reason, "reverse this Supplier Partner sale");
        const reversalDate = lifecycleDate(req.body?.reversalDate);

        const result = await db.transaction(async (tx) => {
          const sale = firstRow(
            await tx.execute(sql`
              SELECT *
              FROM sp_sales
              WHERE id = ${saleId}
                AND company_id = ${companyId}
              FOR UPDATE
            `)
          );
          if (!sale) {
            throw new SpLifecycleError("Supplier Partner sale not found.", "SP_LIFECYCLE_CONFLICT", 404);
          }
          assertSpSaleReversible(sale.status);

          const finalizedSplit = firstRow(
            await tx.execute(sql`
              SELECT id
              FROM sp_profit_splits
              WHERE company_id = ${companyId}
                AND period_month = TO_CHAR(CAST(${sale.sale_date} AS date), 'YYYY-MM')
                AND finalized_at IS NOT NULL
              LIMIT 1
              FOR UPDATE
            `)
          );
          if (finalizedSplit) {
            throw new SpLifecycleError(
              "This sale belongs to a finalized profit-split period. Reopen that period before reversing the sale.",
              "SP_LIFECYCLE_CONFLICT",
              409
            );
          }

          const lines = await tx
            .select()
            .from(spSaleLines)
            .where(and(eq(spSaleLines.saleId, saleId), eq(spSaleLines.companyId, companyId)));
          if (lines.length === 0) {
            throw new SpLifecycleError(
              "The sale has no Supplier Partner lot lines and cannot be reversed safely.",
              "SP_LIFECYCLE_CONFLICT",
              409
            );
          }

          if (!sale.voucher_id) {
            throw new SpLifecycleError(
              "The sale is missing its accounting voucher and cannot be reversed safely.",
              "SP_LIFECYCLE_CONFLICT",
              409
            );
          }

          const originalVoucher = firstRow(
            await tx.execute(sql`
              SELECT *
              FROM vouchers
              WHERE id = ${sale.voucher_id}
                AND company_id = ${companyId}
                AND deleted_at IS NULL
              FOR UPDATE
            `)
          );
          if (!originalVoucher) {
            throw new SpLifecycleError(
              "The original sale voucher is unavailable and the sale cannot be reversed safely.",
              "SP_LIFECYCLE_CONFLICT",
              409
            );
          }

          const originalEntries = await tx
            .select()
            .from(voucherEntries)
            .where(eq(voucherEntries.voucherId, Number(sale.voucher_id)));
          if (originalEntries.length === 0) {
            throw new SpLifecycleError(
              "The original sale voucher has no entries and cannot be reversed safely.",
              "SP_LIFECYCLE_CONFLICT",
              409
            );
          }

          // Phase 22 (C): the exact mirror of the sale voucher, posted with the
          // sale's reversal identity before the stock is restored (the stock
          // events reference it); family number with the generation (was Date.now()).
          const { voucherId: reversalVoucherId } = await postFactoryPartyLineVoucherTx(tx, {
            companyId,
            voucherNumber: (generation) => `SP-SALE-REV-${saleId}-${generation}`,
            voucherDate: reversalDate,
            description: releaseDebtEnglish(`Supplier Partner sale reversal #${saleId} — ${reason}`),
            currency: SP_RELEASE_CURRENCY,
            fxRateToUsd: SP_RELEASE_EXCHANGE_RATE,
            sourceModule: "SP",
            source: { sourceType: "sp-sale-reversal", sourceId: `${companyId}:${saleId}`, phase: "mirror" },
            lines: mirroredUsdLines(originalEntries, `SP sale #${saleId} reversal`),
          });
          const reversalVoucher = { id: reversalVoucherId };

          for (const line of lines) {
            const movement = firstRow(
              await tx.execute(sql`
                SELECT *
                FROM sp_stock_movements
                WHERE id = ${line.movementId}
                  AND company_id = ${companyId}
                FOR UPDATE
              `)
            );
            if (!movement) {
              throw new SpLifecycleError(
                `Stock lot #${line.movementId} is missing; no part of the sale was reversed.`,
                "SP_LIFECYCLE_CONFLICT",
                409
              );
            }

            const restoredRemaining = restoredSpLotQuantity({
              qtyIn: movement.qty_in,
              qtyRemaining: movement.qty_remaining,
              qtyToRestore: line.qtySold,
              context: `Supplier Partner sale #${saleId} lot #${line.movementId}`,
            });

            await tx
              .update(spStockMovements)
              .set({ qtyRemaining: String(restoredRemaining) })
              .where(and(eq(spStockMovements.id, line.movementId), eq(spStockMovements.companyId, companyId)));

            await adjustSpInventoryAtomic(tx, {
              companyId,
              locationId: movement.location_id,
              stockItemId: movement.stock_item_id,
              deltaQty: Number(line.qtySold),
              incomingRate: Number(line.finalUnitCostUsd),
              context: `SP sale reversal #${saleId} lot #${line.movementId}`,
              sourceVoucherType: "SP_SALE_REVERSAL",
              sourceVoucherId: reversalVoucher.id,
            });
          }

          const notes = appendSpLifecycleNote({
            existingNotes: sale.notes,
            action: "SALE REVERSED",
            reason,
            username: req.user?.username ?? req.session?.username,
            date: reversalDate,
          });

          const [updatedSale] = await tx
            .update(spSales)
            .set({ status: "reversed", notes })
            .where(and(eq(spSales.id, saleId), eq(spSales.companyId, companyId)))
            .returning();

          return {
            sale: updatedSale,
            reversalVoucherId: reversalVoucher.id,
            restoredLineCount: lines.length,
          };
        });

        res.json(result);
      } catch (error: unknown) {
        if (respondToSpLifecycleError(res, error)) return;
        if (respondToSpInventoryIntegrityError(res, error)) return;
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  return registerSpContainerCancelRoutes(app);
}
