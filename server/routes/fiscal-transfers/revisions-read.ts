/**
 * fiscalTransferRoutes: stock-transfer notes update.
 *
 * The revision readers that used to live here were shadowed by
 * vouchers/immutableStockTransferRevisionRoutes.ts (registered earlier by
 * voucherRoutes.ts and terminal on every path) and were removed in the
 * dead-code cleanup (Phase 3).
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { db } from "../../db";
import { requireAuth, requireNonPOS } from "../../auth";
import { stockTransferVouchers, vouchers } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { stringIdParams, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

const updateNotesInput = {
  params: stringIdParams,
  body: z.strictObject({ notes: z.string().nullable().optional() }),
} satisfies RequestSchemas;

export function registerStockTransferRevisionReadRoutes(app: Express) {
  // Stock Transfers - PATCH endpoint (notes-only update)
  app.patch(
    "/api/stock-transfers/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(updateNotesInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const id = parseInt(req.params.id);
        if (!id) return res.status(400).json({ message: "Transfer ID is required" });
        const { notes } = req.body;

        const found = await db.transaction(async (tx) => {
          // The transfer belongs to the company through its voucher; another
          // company's transfer answers exactly like a missing one.
          const [transfer] = await tx
            .select({ id: stockTransferVouchers.id, voucherId: stockTransferVouchers.voucherId })
            .from(stockTransferVouchers)
            .innerJoin(vouchers, eq(vouchers.id, stockTransferVouchers.voucherId))
            .where(and(eq(stockTransferVouchers.id, id), eq(vouchers.companyId, companyId)))
            .limit(1);
          if (!transfer) return false;

          await tx
            .update(stockTransferVouchers)
            .set({ notes: notes ?? null })
            .where(eq(stockTransferVouchers.id, transfer.id));
          await tx
            .update(vouchers)
            .set({ description: notes ?? null })
            .where(and(eq(vouchers.id, transfer.voucherId), eq(vouchers.companyId, companyId)));
          return true;
        });
        if (!found) return res.status(404).json({ message: "Transfer not found" });

        res.json({ success: true });
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );
}
