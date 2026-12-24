import { parseId } from "../lib/parseId";
import { getErrorMessage, sendHttpError } from "../lib/httpHandlers";
import { logger } from "../lib/logger";
/**
 * Factory Account WhatsApp Auto-Statement Routes
 *
 * GET  /api/factory/accounts/:accountId/whatsapp-rule  — fetch rule for an account
 * PUT  /api/factory/accounts/:accountId/whatsapp-rule  — upsert rule
 * POST /api/factory/accounts/:accountId/send-statement-whatsapp — manual send
 */

import type { Express, Request, Response, RequestHandler } from "express";
import {
  findAccountWhatsappRule,
  upsertAccountWhatsappRule,
  resolveWhatsappStatementAccount,
  type AccountWhatsappRuleSettings,
} from "../services/accountWhatsappRules";
import { normalizeWhatsAppStatementAccountType } from "@shared/whatsappStatementAccountType";
import { generateAccountStatementPdf } from "../lib/accountStatementPdfGenerator";
import { sendWhatsAppFileByUploadPos } from "../services/whatsappService";
import { format, startOfMonth, endOfMonth } from "date-fns";
import { z } from "zod";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../lib/validateRequest";
import { sendNoCompanySelected } from "../lib/noCompanySelected";

// The accounts screen saves the rule it loaded (the full row, or the
// defaults with id: null) after editing it, so the row's own fields come back.
const whatsappRuleInput = {
  params: z.strictObject({ accountId: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    accountType: z.string().optional(),
    enabled: z.union([z.boolean(), z.number()]).nullable().optional(), // the handler stores Boolean(enabled)
    whatsappChatId: z.string().nullable().optional(),
    sendOnPayment: z.boolean().nullable().optional(),
    sendOnReceipt: z.boolean().nullable().optional(),
    sendOnJournal: z.boolean().nullable().optional(),
    id: z.unknown().optional(), // sent by client/src/pages/accountslegacy/useAccountsLegacyModel.ts; not used
    companyId: z.unknown().optional(), // sent by client/src/pages/accountslegacy/useAccountsLegacyModel.ts; not used
    ledgerAccountId: z.unknown().optional(), // sent by client/src/pages/accountslegacy/useAccountsLegacyModel.ts; not used
    createdAt: z.unknown().optional(), // sent by client/src/pages/accountslegacy/useAccountsLegacyModel.ts; not used
    updatedAt: z.unknown().optional(), // sent by client/src/pages/accountslegacy/useAccountsLegacyModel.ts; not used
  }),
} satisfies RequestSchemas;

type WhatsappRuleBody = z.infer<typeof whatsappRuleInput.body>;
type AccountWhatsappRule = AccountWhatsappRuleSettings;
type StatementVoucherType = "Payment" | "Receipt" | "Journal";

// Account id from the path and the selected company; answers 400 and returns
// null when either is missing or invalid.
function resolveRuleTarget(req: Request, res: Response): { accountId: number; companyId: number } | null {
  const accountId = parseId(req.params.accountId);
  if (accountId === null) {
    res.status(400).json({ message: "Invalid id" });
    return null;
  }
  const companyId = req.session?.currentCompanyId;
  if (!companyId) {
    sendNoCompanySelected(res);
    return null;
  }
  if (isNaN(accountId)) {
    res.status(400).json({ message: "Invalid account ID" });
    return null;
  }
  return { accountId, companyId };
}

// Rule settings as stored, with the same defaults for omitted fields.
function ruleSettingsFromBody(body: WhatsappRuleBody) {
  const { enabled, whatsappChatId, sendOnPayment, sendOnReceipt, sendOnJournal } = body;
  return {
    enabled: Boolean(enabled),
    whatsappChatId: whatsappChatId ?? null,
    sendOnPayment: sendOnPayment ?? true,
    sendOnReceipt: sendOnReceipt ?? true,
    sendOnJournal: sendOnJournal ?? true,
  };
}

// A rule applies when it is enabled with a chat id and its switch for the
// voucher type is on.
function ruleAppliesToVoucher(
  rule: AccountWhatsappRule | undefined,
  voucherType: StatementVoucherType
): rule is AccountWhatsappRule & { whatsappChatId: string } {
  if (!rule || !rule.enabled || !rule.whatsappChatId) return false;
  if (voucherType === "Payment" && !rule.sendOnPayment) return false;
  if (voucherType === "Receipt" && !rule.sendOnReceipt) return false;
  if (voucherType === "Journal" && !rule.sendOnJournal) return false;
  return true;
}

export function registerFactoryWhatsappRoutes(app: Express, requireAuth: RequestHandler) {
  // ── GET rule ──────────────────────────────────────────────────────────────
  app.get("/api/factory/accounts/:accountId/whatsapp-rule", requireAuth, async (req: Request, res: Response) => {
    try {
      const target = resolveRuleTarget(req, res);
      if (!target) return;
      const { accountId, companyId } = target;

      const accountType = normalizeWhatsAppStatementAccountType(req.query.accountType);
      if (!accountType) return res.status(400).json({ message: "Unsupported account type" });
      if (!(await resolveWhatsappStatementAccount(companyId, accountId, accountType)))
        return res.status(404).json({ message: "Account not found" });
      const rule = await findAccountWhatsappRule(companyId, accountId, accountType);

      // Return null-ish defaults when rule doesn't exist yet
      res.json(
        rule ?? {
          id: null,
          companyId,
          ...(accountType === "ledger" ? { ledgerAccountId: accountId } : { accountId, accountType }),
          enabled: false,
          whatsappChatId: null,
          sendOnPayment: true,
          sendOnReceipt: true,
          sendOnJournal: true,
        }
      );
    } catch (err: unknown) {
      logger.error("[factory-wa] GET rule error", { error: err });
      sendHttpError(res, err);
    }
  });

  // ── PUT (upsert) rule ─────────────────────────────────────────────────────
  app.put(
    "/api/factory/accounts/:accountId/whatsapp-rule",
    requireAuth,
    validateRequest(whatsappRuleInput),
    async (req: Request, res: Response) => {
      try {
        const target = resolveRuleTarget(req, res);
        if (!target) return;
        const { accountId, companyId } = target;

        const accountType = normalizeWhatsAppStatementAccountType(req.body.accountType);
        if (!accountType) return res.status(400).json({ message: "Unsupported account type" });
        if (!(await resolveWhatsappStatementAccount(companyId, accountId, accountType)))
          return res.status(404).json({ message: "Account not found" });
        const upserted = await upsertAccountWhatsappRule(
          companyId,
          accountId,
          accountType,
          ruleSettingsFromBody(req.body)
        );
        res.json(upserted);
      } catch (err: unknown) {
        logger.error("[factory-wa] PUT rule error", { error: err });
        sendHttpError(res, err);
      }
    }
  );
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

/**
 * Checks whether a WhatsApp statement would be triggered for this voucher,
 * WITHOUT actually sending. Used so the frontend can prompt the user.
 *
 * Returns { prompt: true, accountId, voucherDate, month } when a rule applies,
 * or { prompt: false } when no rule is configured / applicable.
 */
export async function checkAccountWhatsAppRule(opts: {
  companyId: number;
  accountId: number;
  accountType: string;
  voucherType: "Payment" | "Receipt" | "Journal";
  voucherDate: string;
}): Promise<{ prompt: boolean; accountId?: number; accountType?: string; voucherDate?: string; month?: string }> {
  const { companyId, accountId, accountType, voucherType, voucherDate } = opts;
  const type = normalizeWhatsAppStatementAccountType(accountType);
  if (!type) return { prompt: false };
  try {
    const rule = await findAccountWhatsappRule(companyId, accountId, type);
    if (
      !ruleAppliesToVoucher(rule, voucherType) ||
      !(await resolveWhatsappStatementAccount(companyId, accountId, type))
    )
      return { prompt: false };
    const month = voucherDate.substring(0, 7); // "yyyy-MM"
    return { prompt: true, accountId, ...(type === "ledger" ? {} : { accountType: type }), voucherDate, month };
  } catch {
    return { prompt: false };
  }
}

/**
 * Called after a voucher save (Payment/Receipt/Journal).
 * Fires-and-forgets — never throws, so voucher save is unaffected.
 *
 * Returns a result summary for the API response.
 */
export async function triggerAccountWhatsAppStatement(opts: {
  companyId: number;
  accountId: number;
  accountType: string; // "ledger" | "bank" | ...
  voucherType: "Payment" | "Receipt" | "Journal";
  voucherDate: string; // yyyy-MM-dd
}): Promise<{ sent: boolean; error?: string }> {
  const { companyId, accountId, accountType, voucherType, voucherDate } = opts;

  const type = normalizeWhatsAppStatementAccountType(accountType);
  if (!type) return { sent: false };

  try {
    const rule = await findAccountWhatsappRule(companyId, accountId, type);

    if (!ruleAppliesToVoucher(rule, voucherType)) return { sent: false };

    // Month boundaries from voucher date
    const base = new Date(`${voucherDate}T00:00:00`);
    const startDate = format(startOfMonth(base), "yyyy-MM-dd");
    const endDate = format(endOfMonth(base), "yyyy-MM-dd");
    const monthLabel = format(base, "yyyy-MM");

    const acct = await resolveWhatsappStatementAccount(companyId, accountId, type);
    if (!acct) return { sent: false };
    const accName = acct.name;
    const safeAccName = accName.replace(/[^\w\s.()-]/g, "_");
    const fileName = `${safeAccName} Statement ${monthLabel}.pdf`;
    const caption = `${accName} — Statement ${monthLabel}`;

    const pdfBuf = await generateAccountStatementPdf({
      accountType: type,
      accountId,
      companyId,
      startDate,
      endDate,
      lang: "en",
    });

    const result = await sendWhatsAppFileByUploadPos(rule.whatsappChatId, pdfBuf, fileName, caption);

    if (!result.success) {
      logger.error("[factory-wa] auto-send failed", { accountId, voucherType, error: result.error });
      return { sent: false, error: result.error };
    }

    logger.info(`[factory-wa] statement sent for account ${accountId} (${voucherType}, ${monthLabel})`);
    return { sent: true };
  } catch (err: unknown) {
    logger.error("[factory-wa] auto-send exception", { error: err });
    return { sent: false, error: getErrorMessage(err) };
  }
}
