import { assertApprovedZmwVoucherRate } from "../../services/accounting/zambia/zambiaVoucherRatePolicy";
import type { Express, NextFunction, Request, Response } from "express";
import { requireAuth, requireNonPOS } from "../../auth";
import { db } from "../../db";
import { errorBody, errorStatus } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { PostingValidationError, postBalancedVoucherTx } from "../../services/accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../../services/accounting/database-posting-dependencies/databasePostingDependencies";
import { applyEmployeeBalanceDeltasTx } from "../../services/accounting/employeeBalancePosting";
import { buildManualJournalPostingRequest } from "../../services/accounting/manualJournalPosting";
import {
  applyGoldenCoastOwnerWithdrawalTemplate,
  goldenCoastOwnerWithdrawalTemplatePreview,
  matchGoldenCoastOwnerWithdrawalJournal,
  type GoldenCoastOwnerWithdrawalTransform,
} from "../../services/accounting/golden-coast/goldenCoastOwnerWithdrawalJournal";

import { checkVoucherWhatsAppPrompt } from "./voucherWhatsappPrompt";
import { buildVoucherChangesForCreate, logAudit, snapshotVoucherEntries } from "../helpers/_helpers";
import {
  GC_OWNER_WITHDRAWAL_TEMPLATE_CONFIRM,
  GC_OWNER_WITHDRAWAL_TEMPLATE_MESSAGE,
  syncJournalToOrderCharge,
  writeFactoryDaybook,
  postingStatus,
} from "./centralJournalCreateRouteHelpers";
import { getSessionUserId } from "../../lib/requestContext";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
export {
  GC_OWNER_WITHDRAWAL_TEMPLATE_CONFIRM,
  GC_OWNER_WITHDRAWAL_TEMPLATE_MESSAGE,
} from "./centralJournalCreateRouteHelpers";

const postingDependencies = createDatabasePostingDependencies();

async function createActiveJournal(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (req.body?.optional === true) {
    next();
    return;
  }

  const startedAt = Date.now();
  const userId = req.session.userId;
  const companyId = req.session.currentCompanyId;

  try {
    logger.info("central journal create started", {
      module: "vouchers",
      action: "createJournalCentral",
      userId,
      companyId,
    });

    if (!companyId) {
      sendNoCompanySelected(res);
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

    // Phase 22 (B), D6: the Golden Coast owner-withdrawal template is applied
    // only when the user confirmed it; a matching journal without that answer
    // is refused with the template's lines, and `false` posts it as entered.
    const templateAnswer = req.body?.goldenCoastOwnerWithdrawalTemplate;
    const withdrawalMatch = await matchGoldenCoastOwnerWithdrawalJournal({ companyId, entries });
    if (withdrawalMatch && typeof templateAnswer !== "boolean") {
      res.status(409).json({
        code: GC_OWNER_WITHDRAWAL_TEMPLATE_CONFIRM,
        message: GC_OWNER_WITHDRAWAL_TEMPLATE_MESSAGE,
        template: goldenCoastOwnerWithdrawalTemplatePreview(withdrawalMatch),
      });
      return;
    }
    if (templateAnswer === true && !withdrawalMatch) {
      res.status(400).json({
        code: "GC_OWNER_WITHDRAWAL_TEMPLATE_NOT_APPLICABLE",
        message: "This journal is not a Golden Coast owner withdrawal; post it without the template.",
      });
      return;
    }

    const ownerWithdrawal: GoldenCoastOwnerWithdrawalTransform =
      withdrawalMatch && templateAnswer === true
        ? await applyGoldenCoastOwnerWithdrawalTemplate(companyId, withdrawalMatch)
        : { entries, transformed: false };
    const postingEntries = ownerWithdrawal.entries;

    const applyOwnerWithdrawal = () => {
      if (ownerWithdrawal.transformed) {
        logger.info("Golden Coast owner withdrawal template posted (confirmed by the user)", {
          module: "vouchers",
          action: "createJournalCentral",
          companyId,
          userId,
          amountUsd: ownerWithdrawal.amountUsd,
          gcSalesCashAccountId: ownerWithdrawal.gcSalesCashAccountId,
          hassanEquityAccountId: ownerWithdrawal.hassanEquityAccountId,
          clearingAccountId: ownerWithdrawal.clearingAccountId,
        });
      }
    };
    applyOwnerWithdrawal();

    const approvedRate = await assertApprovedZmwVoucherRate(companyId, voucherDate, currency || "USD", exchangeRate);

    const buildJournal = () => {
      const built = buildManualJournalPostingRequest({
        companyId,
        voucherDate,
        entries: postingEntries,
        notes,
        currency: currency || "USD",
        exchangeRate: approvedRate,
        effectiveDate: effectiveDate || null,
        clientRequestId,
        actor: {
          userId: userId ?? null,
          username: req.session.username || "unknown",
          reason: ownerWithdrawal.transformed ? "Golden Coast owner withdrawal" : "Manual journal creation",
        },
      });

      if (!clientRequestId) {
        logger.warn("Manual journal request did not include a stable clientRequestId", {
          module: "vouchers",
          action: "createJournalCentral",
          userId,
          companyId,
          generatedRequestId: built.clientRequestId,
        });
      }
      return built;
    };
    const built = buildJournal();

    const result = await db.transaction(async (tx) => {
      const posted = await postBalancedVoucherTx(tx, built.request, postingDependencies);

      if (!posted.replayed) {
        await applyEmployeeBalanceDeltasTx({
          tx,
          companyId,
          entries: posted.entries,
        });
        // Wave 16 (B): the rich voucher audit is written in the posting
        // transaction; an audit failure rolls the journal back.
        const auditEntries = await snapshotVoucherEntries(posted.entries, tx);
        await logAudit(
          {
            userId: getSessionUserId(req),
            username: req.session.username || "unknown",
            companyId,
            action: "create",
            tableName: "vouchers",
            recordId: posted.voucher.id,
            recordIdentifier: posted.voucher.voucherNumber,
            changes: buildVoucherChangesForCreate(posted.voucher, auditEntries),
          },
          tx
        );
      }

      return posted;
    });

    let whatsapp: {
      prompt: boolean;
      accountId?: number;
      voucherDate?: string;
      month?: string;
    } = { prompt: false };

    const handleNewJournal = async () => {
      if (!result.replayed) {
        await syncJournalToOrderCharge(companyId, result.entries, result.voucher.id).catch((error: unknown) =>
          logger.error("Central journal order-charge sync failed (non-fatal)", {
            companyId,
            voucherId: result.voucher.id,
            error,
          })
        );

        await writeFactoryDaybook(result, companyId).catch((error: unknown) =>
          logger.error("Central journal factory daybook write failed (non-fatal)", {
            companyId,
            voucherId: result.voucher.id,
            error,
          })
        );

        try {
          const preferredAccount = () =>
            mainAccountId ? { accountId: mainAccountId, accountType: mainAccountType || "ledger" } : undefined;
          whatsapp = await checkVoucherWhatsAppPrompt({
            companyId,
            voucherType: "Journal",
            voucherDate,
            preferred: preferredAccount(),
            entries,
          });
        } catch (error: unknown) {
          logger.error("Central journal WhatsApp rule check failed (non-fatal)", {
            companyId,
            voucherId: result.voucher.id,
            error,
          });
        }
      }

      logger.info("central journal create succeeded", {
        module: "vouchers",
        action: "createJournalCentral",
        userId,
        companyId,
        voucherId: result.voucher.id,
        replayed: result.replayed,
        ownerWithdrawal: ownerWithdrawal.transformed,
        durationMs: Date.now() - startedAt,
      });

      if (!result.replayed) {
        notifyErpCommitted(
          "ERP_VOUCHER_POSTED",
          companyId,
          "voucher",
          result.voucher.id,
          userId,
          result.voucher.voucherNumber,
          "ERP voucher posted"
        );
      }
    };
    await handleNewJournal();
    res.json({
      voucher: result.voucher,
      entries: result.entries,
      whatsapp,
      replayed: result.replayed,
      clientRequestId: built.clientRequestId,
      ownerWithdrawal: getOwnerWithdrawal(ownerWithdrawal),
    });
  } catch (error: unknown) {
    logger.error("central journal create failed", {
      module: "vouchers",
      action: "createJournalCentral",
      userId,
      companyId,
      durationMs: Date.now() - startedAt,
      error,
    });

    const reportJournalFailure = () => {
      if (error instanceof PostingValidationError) {
        res.status(postingStatus(error)).json({ message: error.message, code: error.code });
        return;
      }

      res.status(errorStatus(error)).json(errorBody(error));
    };
    return reportJournalFailure();
  }
}

export function registerCentralJournalCreateRoute(app: Express): void {
  app.post(
    "/api/vouchers/journal",
    requireAuth,
    requireNonPOS,
    (req, res, next) => void createActiveJournal(req, res, next)
  );
}

function getOwnerWithdrawal(ownerWithdrawal: GoldenCoastOwnerWithdrawalTransform) {
  return ownerWithdrawal.transformed
    ? {
        amountUsd: ownerWithdrawal.amountUsd,
        gcSalesCashAccountId: ownerWithdrawal.gcSalesCashAccountId,
        hassanEquityAccountId: ownerWithdrawal.hassanEquityAccountId,
      }
    : undefined;
}
