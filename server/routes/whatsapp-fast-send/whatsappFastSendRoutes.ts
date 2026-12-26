import { sendFailure, recipientName, visibilityFlags, selectLocation, restrictPosAccess } from "./fastSendPresentation";

import type { Express, Request, Response } from "express";
import { and, eq, sql } from "drizzle-orm";

import { requireAuth } from "../../auth";
import { db } from "../../db";
import { getClientDate } from "../../lib/dateUtils";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { enforcePosCapabilityScope } from "../../middleware/posCapabilityScope";
import { enforcePosOperationalPermissionScope } from "../../middleware/posOperationalPermissionScope";
import { generateInvoicePdfMeta } from "../../helpers/generateInvoicePdf";
import { getErpExportVisibility } from "../../helpers/exportVisibility";
import { ledgerAccounts, locations, posShifts, voucherEntries, vouchers } from "@shared/schema";
import { sendBufferFast, serveFastAttachment } from "./whatsappFastSendRoutesSendBufferFast";
import { sendPosStockFast } from "./whatsappFastSendRoutesSendPosStockFast";
import { sendUploadedPdfFast } from "./whatsappFastSendRoutesSendUploadedPdfFast";
import { z } from "zod";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { sendAccountStatementFast } from "./whatsappFastSendRoutesHelpers";
import { defined } from "@shared/defined";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

// Ledger sends supply the selected date bounds (null means unbounded).
// Legacy voucher callers still send a month, defaulting to the current month.
const sendAccountStatementInput = {
  params: z.strictObject({ accountId: stringParam }),
  query: emptyQuery,
  body: z
    .strictObject({
      accountType: z.string().optional(),
      month: z.string().nullable().optional(),
      startDate: z.string().min(1).nullable().optional(),
      endDate: z.string().min(1).nullable().optional(),
      receipt: z
        .strictObject({
          messageId: z.string().regex(/^[A-Za-z0-9_.:-]{6,160}$/),
          senderInstanceId: z.string().min(1).max(64),
        })
        .optional(),
    })
    .optional(),
} satisfies RequestSchemas;

// Ids are read with Number(...); the handlers keep their own id checks.
const numberLike = z.union([z.number(), z.string()]);

// client/src/pages/pos/utils/posPrintHelpers.ts sends { locationId }.
const sendPosStockInput = {
  query: emptyQuery,
  body: z.strictObject({ locationId: numberLike.nullable().optional() }).optional(),
} satisfies RequestSchemas;

// posPrintHelpers.ts sends { voucherId, locationId }; tests/pdf-invoice.test.ts adds dryRun.
const sendPosInvoiceInput = {
  query: emptyQuery,
  body: z
    .strictObject({
      voucherId: numberLike.nullable().optional(),
      locationId: numberLike.nullable().optional(),
      dryRun: z.boolean().optional(),
    })
    .optional(),
} satisfies RequestSchemas;

const sendUploadedPdfInput = {
  query: emptyQuery,
  body: z
    .strictObject({
      pdfBase64: z.string().nullable().optional(),
      locationId: numberLike.nullable().optional(),
      filename: z.string().nullable().optional(),
      caption: z.string().nullable().optional(),
    })
    .optional(),
} satisfies RequestSchemas;

// Why a generated invoice PDF must not be sent, or null when it looks sound.
function invoicePdfProblem(pdfBuffer: Buffer | null | undefined, pageCount: number, itemCount: number) {
  const pdfSize = pdfBuffer?.length ?? 0;
  const validHeader = pdfBuffer && pdfBuffer.slice(0, 4).toString("ascii") === "%PDF";
  const maxReasonablePages = Math.ceil(itemCount / 20) + 4;
  if (!pdfBuffer || pdfSize < 1000 || !validHeader) return "PDF generation failed: invalid or empty PDF";
  if (pageCount > maxReasonablePages) {
    return `PDF page count (${pageCount}) is excessive for ${itemCount} items — aborting WhatsApp send`;
  }
  return null;
}

async function sendPosInvoiceFast(req: Request, res: Response): Promise<void> {
  const startedAt = Date.now();
  try {
    const companyId = req.session.currentCompanyId;
    if (!companyId) {
      sendNoCompanySelected(res);
      return;
    }
    const voucherId = Number(req.body?.voucherId);
    const hasInvalidVoucherId = () => !Number.isInteger(voucherId) || voucherId <= 0;
    if (hasInvalidVoucherId()) {
      res.status(400).json({ message: "Invalid voucherId" });
      return;
    }

    const [voucher] = await db
      .select({
        id: vouchers.id,
        shiftId: vouchers.shiftId,
        locationId: vouchers.locationId,
        isCreditSale: vouchers.isCreditSale,
        voucherDate: vouchers.voucherDate,
      })
      .from(vouchers)
      .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)))
      .limit(1);

    if (!voucher) {
      res.status(404).json({ message: "Voucher not found" });
      return;
    }

    const posScope = restrictPosAccess(req, voucher);
    if (posScope) {
      const [shift] = await db
        .select({ userId: posShifts.userId })
        .from(posShifts)
        .where(eq(posShifts.id, posScope.shiftId))
        .limit(1);
      const hasAccessDenied = () => !shift || shift.userId !== posScope.userId;
      if (hasAccessDenied()) {
        res.status(403).json({ message: "Access denied" });
        return;
      }
    }
    const requestedLocationId = Number(req.body?.locationId);
    const locationId = selectLocation(requestedLocationId, voucher);
    if (!locationId) {
      res.status(400).json({ message: "Voucher has no location" });
      return;
    }

    const [location] = await db
      .select({ id: locations.id, name: locations.name, whatsappGroupChatId: locations.whatsappGroupChatId })
      .from(locations)
      .where(and(eq(locations.id, locationId), eq(locations.companyId, companyId)))
      .limit(1);
    if (!location) {
      res.status(404).json({ message: "Location not found" });
      return;
    }
    const hasWhatsAppGroupConfigured = () => !req.body?.dryRun && !location.whatsappGroupChatId;
    if (hasWhatsAppGroupConfigured()) {
      res.status(400).json({ message: "No WhatsApp group configured for this location" });
      return;
    }
    const erpVis = await getErpExportVisibility(req);
    const { hideProfitCols, compactMode } = visibilityFlags(erpVis);
    const whatsappMode = true;
    const {
      buffer: pdfBuffer,
      pageCount,
      itemCount,
    } = await generateInvoicePdfMeta(voucherId, companyId, req.user?.username, {
      hideProfitCols,
      compactMode,
      whatsappMode,
    });
    const { pdfSize, pdfProblem } = measurePdf(pdfBuffer, pageCount, itemCount);
    const matchesPdfProblemBuffer = () => pdfProblem || !pdfBuffer;
    if (matchesPdfProblemBuffer()) {
      res.status(500).json({ message: pdfProblem });
      return;
    }
    const resolveVoucherClient = () => voucher.voucherDate ?? getClientDate(req);
    const dateStr = resolveVoucherClient().replace(/[^0-9-]/g, "");
    let customerName: string | null = null;
    if (voucher.isCreditSale) {
      const [customerEntry] = await db
        .select({ name: ledgerAccounts.name })
        .from(voucherEntries)
        .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, voucherEntries.ledgerAccountId))
        .where(and(eq(voucherEntries.voucherId, voucherId), sql`${voucherEntries.debitAmount}::numeric > 0`))
        .limit(1);
      customerName = customerEntry?.name || null;
    }

    const rawName = recipientName(customerName, location, dateStr);
    const fileName = `${rawName.replace(/[^\w\s.()-]/g, "_").trim()}.pdf`;

    if (req.body?.dryRun) {
      res.json({
        success: true,
        dryRun: true,
        pdfSize,
        pageCount,
        itemCount,
        filename: fileName,
        compactMode,
        whatsappMode,
      });
      return;
    }

    const result = await sendBufferFast(
      req,
      defined(location.whatsappGroupChatId, "location WhatsApp group"),
      pdfBuffer,
      fileName,
      "",
      "application/pdf"
    );
    if (!result.success) {
      // A 409 stops the client retry loop when delivery is ambiguous.
      return sendFailure(res, result);
    }

    logger.info("POS invoice WhatsApp send accepted", {
      module: "whatsappFastSend",
      action: "sendInvoice",
      companyId,
      voucherId,
      locationId,
      mode: result.mode,
      durationMs: Date.now() - startedAt,
    });
    res.json({ success: true, deliveryMode: result.mode, deliveryStatus: "accepted" });
  } catch (error: unknown) {
    logger.error("[WA fast invoice] failed", { error });
    sendHttpError(res, error);
  }
}

export function registerWhatsAppFastSendRoutes(app: Express): void {
  // Capability-token URL used only by Green API to fetch a just-generated file.
  // Tokens are 256-bit random values and expire automatically after one hour.
  app.get("/api/whatsapp/fast-file/:token", serveFastAttachment);
  app.head("/api/whatsapp/fast-file/:token", serveFastAttachment);

  // These handlers intentionally register before the legacy routes. Direct
  // upload is now the reliable primary path; sendFileByUrl remains a fallback
  // for provider failures and keeps a longer-lived capability URL.
  for (const route of ["/api/pos/send-stock-pdf-backend", "/api/pos/send-stock-pdf"]) {
    app.post(
      route,
      requireAuth,
      enforcePosOperationalPermissionScope,
      enforcePosCapabilityScope,
      validateRequest(sendPosStockInput),
      sendPosStockFast
    );
  }
  for (const route of ["/api/pos/send-invoice-pdf-backend", "/api/pos/send-invoice-whatsapp"]) {
    app.post(
      route,
      requireAuth,
      enforcePosOperationalPermissionScope,
      enforcePosCapabilityScope,
      validateRequest(sendPosInvoiceInput),
      sendPosInvoiceFast
    );
  }
  app.post(
    "/api/pos/send-whatsapp-pdf-upload",
    requireAuth,
    enforcePosOperationalPermissionScope,
    enforcePosCapabilityScope,
    validateRequest(sendUploadedPdfInput),
    sendUploadedPdfFast
  );

  app.post(
    "/api/accounts/:accountId/send-statement-whatsapp",
    requireAuth,
    validateRequest(sendAccountStatementInput),
    sendAccountStatementFast
  );
  app.post(
    "/api/factory/accounts/:accountId/send-statement-whatsapp",
    requireAuth,
    validateRequest(sendAccountStatementInput),
    sendAccountStatementFast
  );
}

function measurePdf(pdfBuffer: Buffer<ArrayBufferLike>, pageCount: number, itemCount: number) {
  const pdfSize = pdfBuffer?.length ?? 0;
  const pdfProblem = invoicePdfProblem(pdfBuffer, pageCount, itemCount);
  return { pdfSize, pdfProblem };
}
