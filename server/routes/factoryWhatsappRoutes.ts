import { parseId } from "../lib/parseId";
import { sendHttpError } from "../lib/httpHandlers";
import { logger } from "../lib/logger";
import type { Express, Request, Response, RequestHandler } from "express";
import {
  findAccountWhatsappRule,
  upsertAccountWhatsappRule,
  resolveWhatsappStatementAccount,
} from "../services/accountWhatsappRules";
import { normalizeWhatsAppStatementAccountType } from "@shared/whatsappStatementAccountType";
import { validateRequest } from "../lib/validateRequest";
import { sendNoCompanySelected } from "../lib/noCompanySelected";
import { whatsappRuleInput, ruleSettingsFromBody } from "../services/factoryWhatsappData";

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
