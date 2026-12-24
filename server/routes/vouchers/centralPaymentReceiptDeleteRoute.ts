import { removeLinkedPaymentRecordsTx } from "../../services/vouchers/removeLinkedPaymentRecordsTx";
import type { Express, NextFunction, Request, Response } from "express";
import { and, eq, sql } from "drizzle-orm";
import { voucherEntries, vouchers } from "@shared/schema";
import { requireAuth, requireRole } from "../../auth";
import { db } from "../../db";
import { getErrorMessage, errorStatus } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { offlineEdgeText } from "../../i18n/offlineEdgeMessages";
import { intercompanyTransferOfVoucher } from "../../services/accounting/intercompanyTransferLegGuard";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { storage } from "../../storage";
import { applyEmployeeBalanceDeltasTx } from "../../services/accounting/employeeBalancePosting";
import { removeFactoryDaybookMirrorTx } from "../../services/accounting/factoryDaybookMirrorRemoval";
import { cancelFxAgentSettlementVoucherTx } from "../../services/factory/fxAgentSettlementCancellation";
import { sessionRetirementActor } from "../../services/accounting/voucher-retirement/voucherRetirement";
import { getClientDate } from "../../lib/dateUtils";
import {
  isPaymentReceiptVoucherType,
  shouldUseCentralPaymentReceiptDeletion,
} from "../../services/accounting/payment-receipt/paymentReceiptDeletionPolicy";
import { buildVoucherChangesForDelete, logAudit, snapshotVoucherEntries } from "../helpers/_helpers";
import { phase9PaymentFollowUpCaptureActive } from "../../edge/paymentOutbox";
import { getSessionUserId } from "../../lib/requestContext";
import { removeRetiredDaybookPayment } from "./centralPaymentReceiptRetiredDaybook";
import { countSalesItems } from "../../services/vouchers/countSalesItems";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

class LegacyPaymentReceiptDeleteRequired extends Error {}

async function deleteActivePaymentReceipt(req: Request, res: Response, next: NextFunction): Promise<void> {
  const startedAt = Date.now();
  const voucherId = Number(req.params.id);
  const companyId = req.session.currentCompanyId;
  const userId = req.session.userId;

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
    if (req.query.daybook === "1") {
      await removeRetiredDaybookPayment(res, { voucher, companyId, voucherId, userId });
      return;
    }
    if (blockedVoucherReason) {
      res.status(403).json({ message: blockedVoucherReason });
      return;
    }

    // Factory LAN server (plan batch 4): the delete route that records the change
    // for the cloud serves it; an intercompany transfer leg stays online-only.
    // A PC in entry mode is served the same way: its recording route captures the change.
    if (phase9PaymentFollowUpCaptureActive()) {
      return routeCapturedPaymentDeletion(req, res, next, voucherId);
    }
    const salesItemCount = voucher.voucherType === "Receipt" ? await countSalesItems(db, voucherId) : 0;
    if (
      !shouldUseCentralPaymentReceiptDeletion({
        voucherType: voucher.voucherType,
        optional: voucher.optional,
        voucherNumber: voucher.voucherNumber,
        salesItemCount,
      })
    ) {
      next();
      return;
    }

    const deletion = await db.transaction(async (tx) => {
      await tx.execute(sql`
        SELECT id FROM vouchers
        WHERE id = ${voucherId} AND company_id = ${companyId}
        FOR UPDATE
      `);

      const [lockedVoucher] = await tx
        .select()
        .from(vouchers)
        .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)))
        .limit(1);

      if (!lockedVoucher) throw new Error("Voucher not found");
      if (
        await cancelFxAgentSettlementVoucherTx({
          tx,
          companyId,
          voucherId,
          actor: sessionRetirementActor(req),
          asOfDate: getClientDate(req),
        })
      ) {
        return { replayed: false, voucher: lockedVoucher, entries: [] };
      }
      if (lockedVoucher.deletedAt) {
        return {
          replayed: true,
          voucher: lockedVoucher,
          entries: [],
        };
      }

      const lockedSalesItemCount = lockedVoucher.voucherType === "Receipt" ? await countSalesItems(tx, voucherId) : 0;
      if (
        !shouldUseCentralPaymentReceiptDeletion({
          voucherType: lockedVoucher.voucherType,
          optional: lockedVoucher.optional,
          voucherNumber: lockedVoucher.voucherNumber,
          salesItemCount: lockedSalesItemCount,
        })
      ) {
        throw new LegacyPaymentReceiptDeleteRequired();
      }

      if (!isPaymentReceiptVoucherType(lockedVoucher.voucherType)) {
        throw new LegacyPaymentReceiptDeleteRequired();
      }

      const entries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));

      await applyEmployeeBalanceDeltasTx({
        tx,
        companyId,
        entries,
        direction: "reverse",
        missingEmployeeBehavior: "skip",
      });

      await removeLinkedPaymentRecordsTx(tx, voucher, userId, req);

      // The Daybook mirror is written inside the posting transaction; it is
      // withdrawn inside the cancelling one, or the Daybook keeps reporting the
      // cash movement of a voucher that no longer stands.
      await removeFactoryDaybookMirrorTx({ tx, companyId, voucherId });

      await tx
        .update(vouchers)
        .set({ deletedAt: new Date() })
        .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)));

      // Wave 16 (B): audited in the deleting transaction; an audit failure
      // rolls the delete back.
      const entrySnapshot = await snapshotVoucherEntries(entries, tx);
      await logAudit(
        {
          userId: getSessionUserId(req),
          username: req.session.username || "unknown",
          companyId,
          action: "delete",
          tableName: "vouchers",
          recordId: voucherId,
          recordIdentifier: lockedVoucher.voucherNumber,
          changes: buildVoucherChangesForDelete(lockedVoucher, entrySnapshot),
        },
        tx
      );

      return {
        replayed: false,
        voucher: lockedVoucher,
        entries,
      };
    });

    logger.info("central Payment/Receipt delete succeeded", {
      module: "vouchers",
      action: "deletePaymentReceiptCentral",
      userId,
      companyId,
      voucherId,
      replayed: deletion.replayed,
      durationMs: Date.now() - startedAt,
    });

    if (!deletion.replayed) {
      notifyErpCommitted(
        "ERP_VOUCHER_DELETED",
        companyId,
        "voucher",
        voucherId,
        userId,
        deletion.voucher.voucherNumber,
        "ERP voucher deleted"
      );
    }
    res.json({
      message: "Voucher deleted successfully",
      replayed: deletion.replayed,
    });
  } catch (error: unknown) {
    if (error instanceof LegacyPaymentReceiptDeleteRequired) {
      next();
      return;
    }

    logger.error("central Payment/Receipt delete failed", {
      module: "vouchers",
      action: "deletePaymentReceiptCentral",
      userId,
      companyId,
      voucherId,
      durationMs: Date.now() - startedAt,
      error,
    });
    res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
  }
}

export function registerCentralPaymentReceiptDeleteRoute(app: Express): void {
  app.delete(
    "/api/vouchers/:id",
    requireAuth,
    requireRole("Admin"),
    (req, res, next) => void deleteActivePaymentReceipt(req, res, next)
  );
}

async function routeCapturedPaymentDeletion(req: Request, res: Response, next: NextFunction, voucherId: number) {
  if (await intercompanyTransferOfVoucher(voucherId)) {
    res.status(409).json({
      code: "EDGE_PAYMENT_INTERCOMPANY_ONLINE_ONLY",
      message: offlineEdgeText("paymentIntercompanyOnlineOnly", req.headers["accept-language"]),
    });
    return;
  }
  next();
  return;
}
