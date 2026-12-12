import { correctClosedManagementLedgerTx } from "../../services/accounting/closedManagementLedgerCorrection";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
// Extracted from ./centralJournalLifecycleRoute.ts to keep that module under the source-size cap.
import { sendPropertiesCutoverRefusal } from "../../services/accounting/voucherCorrectionHelpers";
import type { NextFunction, Request, Response } from "express";
import { db, type DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import { errorStatus, getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { storage } from "../../storage";
import { buildManualJournalPostingRequest } from "../../services/accounting/manualJournalPosting";
import { checkVoucherWhatsAppPrompt } from "./voucherWhatsappPrompt";
import { findIntercompanyCounterpart } from "./intercompanyCounterpartRescale";
import { sendVoucherCorrectionRefusal } from "../../services/accounting/voucherCorrection";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { updateActiveJournalTx } from "./updateActiveJournalTx";
import { expectedVoucherVersion } from "../../services/accounting/voucher/voucherEditVersion";
import { capturePcJournalEditTx, pcJournalEditSnapshotTx } from "./journalPcCapture";
import { pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";
import { sendClosedPeriodCorrection } from "./closedPeriodCorrectionResponse";

type JournalWhatsAppPrompt = {
  prompt: boolean;
  accountId?: number;
  voucherDate?: string;
  month?: string;
};

/** The WhatsApp prompt check is non-fatal: a failure is logged and no prompt is offered. */
async function journalWhatsAppPrompt(p: {
  companyId: number;
  voucherId: number;
  voucherDate: string;
  entries: Parameters<typeof checkVoucherWhatsAppPrompt>[0]["entries"];
  mainAccountId: number | undefined;
  mainAccountType: string | undefined;
}): Promise<JournalWhatsAppPrompt> {
  const { companyId, voucherId, voucherDate, entries, mainAccountId, mainAccountType } = p;
  let whatsapp: JournalWhatsAppPrompt = { prompt: false };
  try {
    whatsapp = await checkVoucherWhatsAppPrompt({
      companyId,
      voucherType: "Journal",
      voucherDate,
      preferred: mainAccountId ? { accountId: mainAccountId, accountType: mainAccountType || "ledger" } : undefined,
      entries,
    });
  } catch (error: unknown) {
    logger.error("Central journal update WhatsApp check failed (non-fatal)", {
      companyId,
      voucherId,
      error,
    });
  }
  return whatsapp;
}

/** A closed-period management journal edit posts a current-period correction before any ordinary edit. */
async function closedPeriodJournalCorrectionTx(
  tx: DbTransaction,
  p: {
    req: Request;
    companyId: number;
    voucherId: number;
    userId: Request["session"]["userId"];
    counterpart: Awaited<ReturnType<typeof findIntercompanyCounterpart>>;
    role: string;
    proposed: Parameters<typeof correctClosedManagementLedgerTx>[1]["proposed"];
  }
) {
  if (p.counterpart || pcLocalEntryMode()) return null;
  return correctClosedManagementLedgerTx(tx, {
    companyId: p.companyId,
    voucherId: p.voucherId,
    role: p.role,
    actor: { userId: String(p.userId), username: p.req.session.username || "unknown" },
    proposed: p.proposed,
    versionCheck: {
      expectedVersion: expectedVoucherVersion(p.req.body),
      route: "PATCH /api/vouchers/:id/journal",
    },
  });
}

export async function updateActiveJournal(req: Request, res: Response, next: NextFunction): Promise<void> {
  const startedAt = Date.now();
  const voucherId = Number(req.params.id);
  const companyId = req.session.currentCompanyId;
  const userId = req.session.userId;

  if (!Number.isInteger(voucherId) || voucherId <= 0) {
    res.status(400).json({ message: "Invalid voucher ID" });
    return;
  }
  if (!companyId) {
    res.status(400).json({ message: "No company selected" });
    return;
  }

  try {
    const existing = await storage.getVoucherById(voucherId);
    if (!existing) {
      res.status(404).json({ message: "Voucher not found" });
      return;
    }
    if (existing.companyId !== companyId) {
      res.status(403).json({ message: "Access denied: Voucher belongs to a different company" });
      return;
    }
    const blockedVoucherReason = voucherMutationBlockReason(existing);
    if (blockedVoucherReason) {
      res.status(403).json({ message: blockedVoucherReason });
      return;
    }

    // Only active Journal -> active Journal updates are converged here. Optional
    // transitions retain the unchanged legacy behavior until their draft lifecycle
    // is separately designed.
    if (existing.voucherType !== "Journal" || existing.optional || req.body?.optional === true) {
      // On a PC in entry mode only an active journal's edit is recorded for the
      // cloud (Phase D1); the compatibility route would commit unrecorded.
      if (pcLocalEntryMode()) {
        res.status(423).json({ code: "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED" });
        return;
      }
      next();
      return;
    }

    const {
      voucherDate,
      entries,
      notes,
      currency,
      exchangeRate,
      effectiveDate,
      clientRequestId,
      mainAccountId,
      mainAccountType,
    } = req.body ?? {};
    if (!voucherDate || !Array.isArray(entries) || entries.length === 0) {
      res.status(400).json({ message: "Missing required fields" });
      return;
    }

    const built = buildManualJournalPostingRequest({
      companyId,
      voucherNumber: existing.voucherNumber,
      voucherDate,
      entries,
      notes,
      currency: currency || "USD",
      exchangeRate: exchangeRate ?? null,
      effectiveDate: effectiveDate || null,
      clientRequestId: clientRequestId || `journal-update-${voucherId}-${Date.now()}`,
      actor: {
        userId: userId ?? null,
        username: req.session.username || "unknown",
        reason: "Manual journal update",
      },
    });

    // Wave 18 (B): the order-charge sync and the intercompany counterpart run
    // inside this transaction. The counterpart belongs to the other company of
    // the transfer, so the transaction is scoped to both (as the intercompany
    // POS mirror is).
    const counterpart = await findIntercompanyCounterpart(voucherId, companyId);
    // The counterpart is the other company's posted voucher: the editor must
    // have access to that company too, or the edit is refused (it would
    // otherwise rewrite books the user cannot see).
    if (counterpart && counterpart.otherCompanyId !== companyId) {
      const accessible = userId ? await getAccessibleCompanyIds(String(userId)) : new Set<number>();
      if (!accessible.has(counterpart.otherCompanyId)) {
        throw new HttpError(
          403,
          "This journal has an intercompany counterpart in a company you cannot access; it cannot be edited here."
        );
      }
    }
    const inEditScope = <T>(work: () => Promise<T>): Promise<T> =>
      counterpart && counterpart.otherCompanyId !== companyId
        ? runWithDatabaseScopeRuntimeContext(
            createTenantDatabaseScope(companyId, [counterpart.otherCompanyId], "authorized-companies"),
            work
          )
        : work();

    const liveAccess = await getActiveCompanyPermissionContext(req);
    const result = await inEditScope(() =>
      db.transaction(async (tx) => {
        const correction = await closedPeriodJournalCorrectionTx(tx, {
          req,
          companyId,
          voucherId,
          userId,
          counterpart,
          role: liveAccess.role,
          proposed: built.request,
        });
        if (correction) return correction;
        // A PC in entry mode records the edit for the cloud with the voucher as
        // it saw it before (Phase D1); elsewhere this does nothing.
        const beforeSha256 = await pcJournalEditSnapshotTx(tx, companyId, voucherId, counterpart);
        const edited = await updateActiveJournalTx(tx, {
          companyId,
          voucherId,
          built,
          counterpart,
          actor: { userId, username: req.session.username },
          versionCheck: { expectedVersion: expectedVoucherVersion(req.body), route: "PATCH /api/vouchers/:id/journal" },
        });
        await capturePcJournalEditTx(tx, {
          companyId,
          voucherId,
          beforeSha256,
          body: { voucherDate, entries, notes, currency, exchangeRate, effectiveDate },
          actor: { userId: String(userId), username: req.session.username || "unknown" },
        });
        return edited;
      })
    );

    if (sendClosedPeriodCorrection(res, result)) return;
    const whatsapp = await journalWhatsAppPrompt({
      companyId,
      voucherId,
      voucherDate,
      entries,
      mainAccountId,
      mainAccountType,
    });

    logger.info("central journal update succeeded", {
      module: "vouchers",
      action: "updateJournalCentral",
      userId,
      companyId,
      voucherId,
      durationMs: Date.now() - startedAt,
    });
    notifyErpCommitted(
      "ERP_VOUCHER_UPDATED",
      companyId,
      "voucher",
      voucherId,
      userId,
      result.voucher.voucherNumber,
      "ERP voucher updated"
    );
    res.json({ voucher: result.voucher, entries: result.entries, whatsapp });
  } catch (error: unknown) {
    logger.error("central journal update failed", {
      module: "vouchers",
      action: "updateJournalCentral",
      userId,
      companyId,
      voucherId,
      durationMs: Date.now() - startedAt,
      error,
    });
    if (sendVoucherCorrectionRefusal(res, error)) return;
    if (sendPropertiesCutoverRefusal(res, error)) return;
    res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
  }
}
