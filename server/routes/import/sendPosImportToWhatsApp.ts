// Extracted from ./registerPosImportRoutes.ts
import type { Request } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { eq } from "drizzle-orm";
import { db } from "../../db";
import { generateInvoicePdf } from "../../helpers/generateInvoicePdf";
import { generateStockPdf } from "../../helpers/generateStockPdf";
import { getErpExportVisibility } from "../../helpers/exportVisibility";
import { sendWhatsAppFileByUploadPos, sendWhatsAppFileToChatIdPos } from "../../services/whatsappService";
import { companies } from "@shared/schema";

/** After an import: the invoice PDF and the location's stock report go to its WhatsApp group. */
export async function sendPosImportToWhatsApp(
  req: Request,
  {
    companyId,
    chatId,
    locationName,
    importedLocationId,
    importedSaleDate,
    voucherDate,
    voucherId,
    senderName,
    dateString,
  }: {
    companyId: number;
    chatId: string;
    locationName: string;
    importedLocationId: number;
    importedSaleDate: string;
    voucherDate: string | null;
    voucherId: number;
    senderName: string;
    dateString: string;
  }
) {
  try {
    const visibility = await getErpExportVisibility(req);
    const hideProfitCols = visibility.hideSelling || visibility.hideCost;
    const pdfBuffer = await generateInvoicePdf(voucherId, companyId, senderName, { hideProfitCols });
    const safeDate = (voucherDate ?? importedSaleDate).replace(/[^0-9-]/g, "");
    const fileName =
      `${locationName} Invoice ${safeDate}`
        .replace(/[^\w\s.()-]/g, "_")
        .replace(/\s+/g, " ")
        .trim() + ".pdf";
    const invoiceResult = await sendWhatsAppFileByUploadPos(chatId, pdfBuffer, fileName, "");
    if (!invoiceResult.success) logger.error(`[POSImport-bg] Invoice send failed: ${invoiceResult.error}`);
    else logger.info(`[POSImport-bg] Invoice sent: ${fileName} → ${chatId}`);
  } catch (error: unknown) {
    logger.error("[POSImport-bg] Invoice send error:", { error: getErrorMessage(error) });
  }

  try {
    const [company] = await db
      .select({ name: companies.name })
      .from(companies)
      .where(eq(companies.id, companyId))
      .limit(1);
    const companyName = company?.name || "Company";
    const { buffer, pageCount, rowCount } = await generateStockPdf(
      companyId,
      companyName,
      importedLocationId,
      locationName
    );
    const maxAllowedPages = Math.ceil(rowCount / 20) + 5;
    if (pageCount > maxAllowedPages) {
      logger.error(`[POSImport-bg] Stock PDF safety guard: ${pageCount} pages for ${rowCount} rows — not sent`);
    } else {
      const stampString = new Date().toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
      const stockName = `${locationName} STK ${companyName} ${dateString}`.replace(/[^\w\s.()-]/g, "_").trim();
      const stockResult = await sendWhatsAppFileToChatIdPos(
        chatId,
        buffer,
        `${stockName}.pdf`,
        `Stock Report — ${locationName}\n${stampString}`
      );
      if (!stockResult.success) logger.error(`[POSImport-bg] Stock send failed: ${stockResult.error}`);
      else logger.info(`[POSImport-bg] Stock report sent: ${stockName}.pdf → ${chatId}`);
    }
  } catch (error: unknown) {
    logger.error("[POSImport-bg] Stock send error:", { error: getErrorMessage(error) });
  }
}
