import type { Express, Request, Response } from "express";
import { requireAuth, requireRole } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";

import { getClientDate } from "../../lib/dateUtils";
import { logger } from "../../lib/logger";
import { PostingValidationError } from "../../services/accounting/centralPostingEngine";
import { sendInventoryCutoverRefusal } from "../../services/accounting/perpetualInventory/cutoverRefusal";

import { exactReversalInput, postingStatus } from "../../services/vouchers/voucherExactReversal";
import { reverseVoucherExactly } from "../../services/vouchers/reverseVoucherExactly";

export function registerVoucherExactReversalRoute(app: Express): void {
  app.post(
    "/api/vouchers/:voucherId/exact-reversal",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(exactReversalInput),
    async (req: Request, res: Response) => {
      const companyId = req.session.currentCompanyId;
      if (!companyId) {
        return res.status(400).json({ code: "COMPANY_REQUIRED", message: "No company selected" });
      }

      const originalVoucherId = Number(req.params.voucherId);
      if (!Number.isInteger(originalVoucherId) || originalVoucherId <= 0) {
        return res.status(400).json({ code: "VOUCHER_ID_INVALID", message: "Invalid voucher id in request path." });
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const reversalDate = typeof body.reversalDate === "string" ? body.reversalDate : getClientDate(req);
      const reversalVoucherNumber =
        typeof body.reversalVoucherNumber === "string" && body.reversalVoucherNumber.trim()
          ? body.reversalVoucherNumber.trim()
          : `REV-${originalVoucherId}`;

      try {
        const result = await reverseVoucherExactly({
          companyId,
          originalVoucherId,
          reversalVoucherNumber,
          reversalDate,
          body,
          sessionUserId: req.session.userId,
          sessionUsername: req.session.username,
        });

        logger.info("Exact voucher reversal posted", {
          module: "accounting",
          action: "voucher-reversal",
          companyId,
          userId: req.session.userId,
          originalVoucherId,
          replayed: result.replayed === true,
        });

        return res.status(result.replayed === true ? 200 : 201).json(result);
      } catch (error: unknown) {
        if (sendInventoryCutoverRefusal(res, error)) return;
        if (error instanceof PostingValidationError) {
          logger.warn("Exact voucher reversal refused", {
            module: "accounting",
            action: "voucher-reversal",
            companyId,
            userId: req.session.userId,
            originalVoucherId,
            code: error.code,
          });
          return res.status(postingStatus(error)).json({ code: error.code, message: error.message });
        }
        throw error;
      }
    }
  );
}
