import type { Express, NextFunction, Request, Response } from "express";

import { requireAuth, requireNonPOS, requireRole } from "../../auth";

import { getErrorMessage, errorStatus } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { storage } from "../../storage";

import { sendVoucherCorrectionRefusal } from "../../services/accounting/voucherCorrection";
import { updateActiveJournal } from "./updateActiveJournal";

import { sessionRetirementActor } from "../../services/accounting/voucher-retirement/voucherRetirement";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { deleteJournal } from "../../services/vouchers/deleteJournal";

// Phase 22 (B), D8: the counterpart rescale lives in intercompanyCounterpartRescale.ts.
export {
  INTERCOMPANY_COUNTERPART_MIXED_CURRENCY_MESSAGE,
  INTERCOMPANY_COUNTERPART_ZERO_TOTAL_MESSAGE,
} from "../../services/vouchers/intercompanyCounterpartRescale";

async function deleteActiveJournal(req: Request, res: Response, next: NextFunction): Promise<void> {
  const voucherId = Number(req.params.id);
  const companyId = req.session.currentCompanyId;
  if (!Number.isInteger(voucherId) || voucherId <= 0) {
    res.status(400).json({ message: "Invalid voucher ID" });
    return;
  }
  if (!companyId) {
    sendNoCompanySelected(res);
    return;
  }

  try {
    const voucher = await storage.getVoucherById(voucherId);
    if (!voucher) {
      res.status(404).json({ message: "Voucher not found" });
      return;
    }
    if (voucher.companyId !== companyId) {
      res.status(403).json({ message: "Access denied: Voucher belongs to a different company" });
      return;
    }
    const blockedVoucherReason = voucherMutationBlockReason(voucher);
    if (blockedVoucherReason) {
      res.status(403).json({ message: blockedVoucherReason });
      return;
    }

    // Keep every non-journal and optional-voucher deletion on the existing route.
    if (voucher.voucherType !== "Journal" || voucher.optional) {
      next();
      return;
    }

    const deletion = await deleteJournal({
      voucherId,
      companyId,
      voucher,
      retirementActor: sessionRetirementActor(req),
      sessionUserId: req.session.userId,
      sessionUsername: req.session.username,
    });

    if (!deletion.replayed) {
      notifyErpCommitted(
        "ERP_VOUCHER_DELETED",
        companyId,
        "voucher",
        voucherId,
        req.session.userId,
        deletion.voucher.voucherNumber,
        "ERP voucher deleted"
      );
    }
    res.json({
      message: "Voucher deleted successfully",
      replayed: deletion.replayed,
    });
  } catch (error: unknown) {
    logger.error("central journal delete failed", {
      module: "vouchers",
      action: "deleteJournalCentral",
      companyId,
      voucherId,
      error,
    });
    if (sendVoucherCorrectionRefusal(res, error)) return;
    res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
  }
}

export function registerCentralJournalLifecycleRoutes(app: Express): void {
  app.patch(
    "/api/vouchers/:id/journal",
    requireAuth,
    requireNonPOS,
    (req, res, next) => void updateActiveJournal(req, res, next)
  );
  app.delete(
    "/api/vouchers/:id",
    requireAuth,
    requireRole("Admin"),
    (req, res, next) => void deleteActiveJournal(req, res, next)
  );
}
