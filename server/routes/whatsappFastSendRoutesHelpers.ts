// Extracted from ./whatsappFastSendRoutes.ts
import type { Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { format, startOfMonth, endOfMonth } from "date-fns";
import { db } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { logger } from "../lib/logger";
import { parseId } from "../lib/parseId";
import { generateAccountStatementPdf } from "../lib/accountStatementPdfGenerator";
import { factoryAccountWhatsappRules, ledgerAccounts } from "@shared/schema";
import { sendBufferFast } from "./whatsappFastSendRoutesSendBufferFast";

export async function sendAccountStatementFast(req: Request, res: Response): Promise<void> {
  const startedAt = Date.now();
  try {
    const accountId = parseId(req.params.accountId);
    if (accountId === null) {
      res.status(400).json({ message: "Invalid id" });
      return;
    }
    const companyId = req.session.currentCompanyId;
    if (!companyId) {
      res.status(400).json({ message: "No company selected" });
      return;
    }

    const [[account], [rule]] = await Promise.all([
      db
        .select({ id: ledgerAccounts.id, name: ledgerAccounts.name })
        .from(ledgerAccounts)
        .where(and(eq(ledgerAccounts.id, accountId), eq(ledgerAccounts.companyId, companyId))),
      db
        .select({ whatsappChatId: factoryAccountWhatsappRules.whatsappChatId })
        .from(factoryAccountWhatsappRules)
        .where(
          and(
            eq(factoryAccountWhatsappRules.companyId, companyId),
            eq(factoryAccountWhatsappRules.ledgerAccountId, accountId)
          )
        ),
    ]);

    if (!account) {
      res.status(404).json({ message: "Account not found" });
      return;
    }
    if (!rule?.whatsappChatId) {
      res.status(400).json({ message: "No WhatsApp target configured for this account" });
      return;
    }

    const month = typeof req.body?.month === "string" ? req.body.month : undefined;
    const base = month ? new Date(`${month}-01T00:00:00`) : new Date();
    const startDate = format(startOfMonth(base), "yyyy-MM-dd");
    const endDate = format(endOfMonth(base), "yyyy-MM-dd");
    const monthLabel = month ?? format(base, "yyyy-MM");
    const safeName = account.name.replace(/[^\w\s.()-]/g, "_");
    const fileName = `${safeName} Statement ${monthLabel}.pdf`;
    const caption = `${account.name} — Statement ${monthLabel}`;

    const pdfBuffer = await generateAccountStatementPdf({
      accountType: "ledger",
      accountId,
      companyId,
      startDate,
      endDate,
      lang: "en",
    });

    const result = await sendBufferFast(req, rule.whatsappChatId, pdfBuffer, fileName, caption);
    if (!result.success) {
      res.status(502).json({ message: result.error ?? "WhatsApp send failed" });
      return;
    }

    logger.info("Account statement WhatsApp send accepted", {
      module: "whatsappFastSend",
      action: "sendAccountStatement",
      companyId,
      accountId,
      mode: result.mode,
      durationMs: Date.now() - startedAt,
    });
    res.json({ success: true, fileName, deliveryMode: result.mode, deliveryStatus: "accepted" });
  } catch (error: unknown) {
    logger.error("[WA fast account statement] failed", { error });
    res.status(500).json({ message: getErrorMessage(error) });
  }
}
