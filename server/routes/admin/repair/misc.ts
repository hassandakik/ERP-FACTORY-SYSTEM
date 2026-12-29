/**
 * adminRepairRoutes: AdminRepairMisc endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage, sendHttpError } from "../../../lib/httpHandlers";
import { validateRequest } from "../../../lib/validateRequest";
import { logger } from "../../../lib/logger";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import { db } from "../../../db";
import { requireAuth, requireRole, requireNonPOS } from "../../../auth";
import { salesItems, vouchers } from "@shared/schema";
import { eq, and } from "drizzle-orm";

import {
  assertStoredVoucherLinesValidTx,
  replacementErrorStatus,
} from "../../../services/accounting/voucher/voucherEntryReplacement";

import { getSessionUserId } from "../../../lib/requestContext";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { finalizeVoucherInput, devSeedInput } from "../../../services/admin/repair/stockMovementRepairInput";
import { finalizeVoucher } from "../../../services/admin/repair/finalizeVoucher";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

export function registerAdminRepairMiscRoutes(app: Express) {
  // Finalizing activates a voucher, so it is an Admin/Owner action that must leave
  // the voucher's stored lines valid for an active voucher, and is audited
  // (wave 9 ledger safety: it used to be open to every non-POS role, unchecked).
  app.post(
    "/api/vouchers/:id/finalize",
    requireAuth,
    requireNonPOS,
    requireRole("Admin", "Owner"),
    validateRequest(finalizeVoucherInput),
    async (req, res) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const voucherId = parseInt(req.params.id);
        if (isNaN(voucherId)) return res.status(400).json({ message: "Invalid voucher ID" });

        const [voucher] = await db
          .select()
          .from(vouchers)
          .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)));

        if (!voucher) return res.status(404).json({ message: "Voucher not found" });
        const blockedVoucherReason = voucherMutationBlockReason(voucher);
        if (blockedVoucherReason) {
          return res.status(403).json({ message: blockedVoucherReason });
        }
        if (!voucher.optional) return res.status(400).json({ message: "Voucher is already finalized" });

        // A POS sale cannot be finalized by flipping the header flag: this
        // bypasses the stock reversal ledger, would leave returned inventory
        // in stock and would overstate assets. The dedicated PATCH route locks
        // the sale and reissues its items, value, and COGS together.
        const [itemizedSaleLine] = ["Sales", "Receipt", "POS"].includes(voucher.voucherType)
          ? await db.select({ id: salesItems.id }).from(salesItems).where(eq(salesItems.voucherId, voucherId)).limit(1)
          : [];
        if (itemizedSaleLine) {
          return res.status(409).json({
            code: "POS_SALE_ACTIVATION_REQUIRES_STOCK_TOGGLE",
            message:
              "Reactivate POS sales using PATCH /api/vouchers/:id/optional with optional=false so stock and accounting are restored together.",
          });
        }

        // Refused before any side effect when the lines do not satisfy the
        // active-voucher rules for the type (a balanced type must balance exactly).
        try {
          await assertStoredVoucherLinesValidTx(db, { ...voucher, optional: false });
        } catch (validationError: unknown) {
          const status = replacementErrorStatus(validationError);
          if (status) return res.status(status).json({ message: getErrorMessage(validationError) });
          throw validationError;
        }

        // For stock transfers: apply inventory changes on finalization
        const updated = await finalizeVoucher({
          voucher,
          voucherId,
          companyId,
          sessionUserId: req.session.userId,
          sessionUsername: req.session.username,
          userId: getSessionUserId(req),
        });

        res.json(updated);
      } catch (error: unknown) {
        logger.error("Finalize voucher error:", { error: error });
        sendHttpError(res, error);
      }
    }
  );

  app.post("/api/dev/seed", requireAuth, requireRole("Admin"), validateRequest(devSeedInput), async (req, res) => {
    if (process.env.NODE_ENV !== "development") {
      return res.status(403).json({ message: "Dev seed only available in development" });
    }
    try {
      const { runDevSeed } = await import("../../../seedDev");
      const summary = await runDevSeed();
      logger.info("\n=== SEED DATA SUMMARY ===");
      logger.info(`Products: ${summary.products}`);
      logger.info(`Bales: ${summary.bales}`);
      logger.info(`Label Prints: ${summary.labelPrints} (${summary.scannedLabels} scanned)`);
      logger.info(`\nSample ARTICLE codes: ${summary.sampleArticleCodes.join(", ")}`);
      logger.info(`Sample REFERENCE numbers: ${summary.sampleReferenceNumbers.join(", ")}`);
      logger.info("========================\n");
      res.json(summary);
    } catch (error: unknown) {
      logger.error("Seed error:", { error: error });
      sendHttpError(res, error);
    }
  });

  // ==========================================
  // ERP User Page Access
  // ==========================================
}
