// Extracted from ./whatsappFastSendRoutes.ts
import type { Request, Response } from "express";
import { format, startOfMonth, endOfMonth } from "date-fns";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { parseId } from "../../lib/parseId";
import { generateAccountStatementPdf } from "../../lib/accountStatementPdfGenerator";
import { validateStatementDateRange } from "../../lib/accountStatementExportSafety";
import { findAccountWhatsappRule, resolveWhatsappStatementAccount } from "../../services/accountWhatsappRules";
import { normalizeWhatsAppStatementAccountType } from "@shared/whatsappStatementAccountType";
import { sendBufferFast } from "./whatsappFastSendRoutesSendBufferFast";
import { getPosWaSettings } from "../../services/whatsappServiceHelpers";
import { readAccountStatementWhatsAppReceipt } from "../../services/accountStatementWhatsAppDelivery";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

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
      sendNoCompanySelected(res);
      return;
    }

    const accountType = normalizeWhatsAppStatementAccountType(req.body?.accountType);
    if (!accountType) {
      res.status(400).json({ message: "Unsupported account type" });
      return;
    }
    const [account, rule] = await Promise.all([
      resolveWhatsappStatementAccount(companyId, accountId, accountType),
      findAccountWhatsappRule(companyId, accountId, accountType),
    ]);

    if (!account) {
      res.status(404).json({ message: "Account not found" });
      return;
    }
    if (!rule?.whatsappChatId) {
      res.status(400).json({ message: "No WhatsApp target configured for this account" });
      return;
    }

    // Receipt checks are read-only and use the current company/account rule. They
    // never generate another PDF or send another WhatsApp message.
    if (req.body?.receipt) {
      await respondWithReceipt(req, res, rule.whatsappChatId);
      return;
    }
    const period = statementPeriod(req, res);
    if (!period) return;
    const { startDate, endDate, periodLabel } = period;
    const safeName = account.name.replace(/[^\w\s.()-]/g, "_");
    const fileName = `${safeName} Statement ${periodLabel}.pdf`;
    const caption = `${account.name} — Statement ${periodLabel}`;

    const pdfBuffer = await generateAccountStatementPdf({
      accountType,
      accountId,
      companyId,
      startDate,
      endDate,
      lang: "en",
    });

    const result = await sendBufferFast(req, rule.whatsappChatId, pdfBuffer, fileName, caption, "application/pdf", {
      exactStatementSender: true,
    });
    if (!result.success) {
      res.status(result.uncertain ? 409 : 502).json({ message: result.error ?? "WhatsApp send failed" });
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
    res.json({
      success: true,
      fileName,
      deliveryMode: result.mode,
      deliveryStatus: "accepted",
      ...(result.messageId && result.senderInstanceId
        ? { messageId: result.messageId, senderInstanceId: result.senderInstanceId }
        : {}),
    });
  } catch (error: unknown) {
    logger.error("[WA fast account statement] failed", { error });
    sendHttpError(res, error);
  }
}

async function respondWithReceipt(req: Request, res: Response, chatId: string) {
  if (req.body.month !== undefined || req.body.startDate !== undefined || req.body.endDate !== undefined) {
    res.status(400).json({ message: "Receipt checks cannot include statement dates" });
    return;
  }
  const settings = await getPosWaSettings();
  if (!settings || settings.instanceId !== req.body.receipt.senderInstanceId) {
    res.status(409).json({ message: "The WhatsApp sender changed; check the original GREEN API instance." });
    return;
  }
  const deliveryStatus = await readAccountStatementWhatsAppReceipt(settings, chatId, req.body.receipt.messageId);
  res.json({ success: true, deliveryStatus });
}

function rangeLabel(startDate: string | undefined, endDate: string | undefined) {
  if (startDate && endDate) return `${startDate} to ${endDate}`;
  if (startDate) return `From ${startDate}`;
  if (endDate) return `Up to ${endDate}`;
  return "All Time";
}

function statementPeriod(req: Request, res: Response) {
  const month = statementMonth(req);
  // Explicit null bounds are intentional; All Time must never default to this month.
  const hasDateRange = includesDateRange(req);
  let startDate: string | undefined;
  let endDate: string | undefined;
  let periodLabel: string;
  if (hasDateRange) {
    if (month) {
      res.status(400).json({ message: "Specify a date range or a month, not both" });
      return;
    }
    startDate = req.body?.startDate ?? undefined;
    endDate = req.body?.endDate ?? undefined;
    const validation = validateStatementDateRange(startDate, endDate);
    if (!validation.ok) {
      res.status(400).json({ message: validation.message });
      return;
    }
    periodLabel = rangeLabel(startDate, endDate);
  } else {
    if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      res.status(400).json({ message: "month must be in YYYY-MM format" });
      return;
    }
    const base = month ? new Date(`${month}-01T00:00:00`) : new Date();
    startDate = format(startOfMonth(base), "yyyy-MM-dd");
    endDate = format(endOfMonth(base), "yyyy-MM-dd");
    periodLabel = month || format(base, "yyyy-MM");
  }
  return { startDate, endDate, periodLabel };
}

function statementMonth(req: Request): string | undefined {
  return typeof req.body?.month === "string" ? req.body.month : undefined;
}

function includesDateRange(req: Request) {
  return req.body?.startDate !== undefined || req.body?.endDate !== undefined;
}
