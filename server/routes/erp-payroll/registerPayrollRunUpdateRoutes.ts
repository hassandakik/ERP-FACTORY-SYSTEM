import { previewDraftAdvances } from "../../services/payroll/draftAdvanceReview";
import { runSourceCorrection } from "../../services/accounting/managementSourceRevisions";
import { correctClosedPayrollTx } from "../../services/payroll/closedPayrollCorrection";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { sendVoucherCorrectionRefusal } from "../../services/accounting/voucherCorrection";
// Extracted from ./runs.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireAuth, requireNonPOS } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { updatePayrollRunInput } from "./payrollWriteSchemas";
import { triggerAccountWhatsAppStatement } from "../../services/factoryWhatsappData";
import { sessionPostingActor } from "../../services/accounting/erp-voucher-posting/erpVoucherPosting";
import { ZambiaVoucherRateError } from "../../services/accounting/zambia/zambiaVoucherRatePolicy";
import {
  loadErpPayrollRun,
  payErpPayrollRun,
  updateErpPayrollRunDraft,
} from "../../services/payroll/erpPayrollRunUpdate";
import { PayrollServiceError } from "../../services/payroll/payrollServiceError";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

/** WhatsApp auto-statement for the paying account (non-fatal; per-account rule in Accounts → WhatsApp). */
async function notifyPayrollPayment(companyId: number, paymentAccountId: number, payDate: string) {
  try {
    return await triggerAccountWhatsAppStatement({
      companyId,
      accountId: paymentAccountId,
      accountType: "ledger",
      voucherType: "Payment",
      voucherDate: payDate,
    });
  } catch (waErr: unknown) {
    logger.error("[payroll-wa] WhatsApp trigger error (non-fatal):", { error: waErr });
    return { sent: false };
  }
}

export function registerPayrollRunUpdateRoutes(app: Express) {
  // Update a DRAFT run's items / mark as PAID
  app.patch(
    "/api/payroll/runs/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(updatePayrollRunInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const runId = parseInt(req.params.id);
        const { action, items, paymentAccountId, date, notes, currency, exchangeRate } = req.body;

        if (action === "correct-closed") {
          const access = await getActiveCompanyPermissionContext(req);
          const result = await runSourceCorrection((tx) =>
            correctClosedPayrollTx(tx, {
              companyId,
              runId,
              actor: { userId: access.userId, username: req.session.username || "unknown", role: access.role },
              reason: notes || "",
              expectedRevision: req.body.expectedRevision,
              items: req.body.correctionItems ?? [],
              paymentAccountId: paymentAccountId == null ? undefined : Number(paymentAccountId),
            })
          );
          return res.json(result);
        }
        if (action === "preview-advances") return res.json(await previewDraftAdvances(companyId, runId));
        if (action === "pay") {
          const paid = await payErpPayrollRun({
            companyId,
            runId,
            paymentAccountId,
            currency,
            exchangeRate,
            advanceReview: req.body.advanceReview,
            actor: sessionPostingActor(req, "Payroll run payment"),
          });
          const whatsapp = await notifyPayrollPayment(companyId, paid.paymentAccountId, paid.payDate);
          return res.json({ ...paid.updated, voucher: paid.voucher, whatsapp });
        }

        if (isDraftUpdate(action)) {
          return res.json(await updateErpPayrollRunDraft({ companyId, runId, items, date, notes }));
        }

        await loadErpPayrollRun(companyId, runId);
        res.status(400).json({ message: "Unknown action" });
      } catch (e: unknown) {
        if (sendVoucherCorrectionRefusal(res, e)) return;
        if (e instanceof PayrollServiceError)
          return res.status(e.statusCode).json({ message: e.message, ...e.details });
        res.status(e instanceof ZambiaVoucherRateError ? 409 : 500).json({ message: getErrorMessage(e) });
      }
    }
  );
}

function isDraftUpdate(action: string | null | undefined) {
  return action === "update" || !action;
}
