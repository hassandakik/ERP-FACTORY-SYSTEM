// Extracted from ./posImportRoutes.ts to keep that module under the source-size cap.
import type { Express } from "express";
import { getErrorMessage, HttpError } from "../lib/httpHandlers";
import { PosZmwRateError } from "../services/pos/posZmwRatePolicy";
import { logger } from "../lib/logger";
import {
  addInventoryValues,
  multiplyInventoryValues,
  subtractInventoryValues,
  toInventoryDecimal,
} from "../lib/inventoryMath";
import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { storage } from "../storage";
import { requireAuth } from "../auth";
import { validateRequest } from "../lib/validateRequest";
import { posSalesImportInput, salesImportParseInput, salesImportValidateInput } from "./salesImportRouteSchemas";
import { spreadsheetUpload } from "./_helpers";
import { createWorkbook, jsonToSheet, readExcel, sheetToJson, writeWorkbook } from "../excelHelper";
import { getClientDate } from "../lib/dateUtils";
import { generateInvoicePdf } from "../helpers/generateInvoicePdf";
import { generateStockPdf } from "../helpers/generateStockPdf";
import { getErpExportVisibility } from "../helpers/exportVisibility";
import { sendWhatsAppFileByUploadPos, sendWhatsAppFileToChatIdPos } from "../services/whatsappService";
import { companies, inventory } from "@shared/schema";
import { sendBaleMirrorMovementRefusal } from "../services/accounting/perpetualInventory/cutoverRefusal";
import { firstNumeric, firstPresent, type PosImportItem, type ValidatedPosImportItem } from "./posImportRoutesTypes";
import { validatePosImportRequest } from "./validatePosImportRequest";
import { postPosImportSale } from "./postPosImportSale";

export function registerPosImportRoutes(app: Express) {
  app.post(
    "/api/pos-import/parse",
    requireAuth,
    spreadsheetUpload.single("file"),
    validateRequest(salesImportParseInput),
    async (req, res) => {
      try {
        if (!req.session.currentCompanyId) return res.status(400).json({ message: "No company selected" });
        if (!req.file) return res.status(400).json({ message: "No file uploaded" });

        const workbook = await readExcel(req.file.buffer);
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = sheetToJson(worksheet);
        if (rows.length === 0) return res.status(400).json({ message: "Excel file is empty" });

        const items: PosImportItem[] = [];
        let totalValue = toInventoryDecimal(0);
        for (let index = 0; index < rows.length; index++) {
          const row = rows[index];
          const barcode = firstPresent(row, "Barcode", "barcode", "Code", "code");
          const quantity = toInventoryDecimal(firstNumeric(row, "Quantity", "quantity", "Qty", "qty"));
          const rate = toInventoryDecimal(firstNumeric(row, "Rate", "rate", "Price", "price"));
          if (!barcode || !quantity.isPositive() || !rate.isPositive()) continue;

          const itemValue = multiplyInventoryValues(quantity, rate);
          totalValue = addInventoryValues(totalValue, itemValue);
          items.push({
            rowNum: index + 2,
            barcode: String(barcode).trim(),
            quantity: quantity.toNumber(),
            rate: rate.toNumber(),
            value: itemValue.toNumber(),
          });
        }

        res.json({ items, totalValue: totalValue.toNumber(), fileName: req.file.originalname });
      } catch (error: unknown) {
        logger.error("POS Import parse error:", { error });
        res.status(400).json({ message: getErrorMessage(error) || "Failed to parse Excel file" });
      }
    }
  );

  app.post("/api/pos-import/validate", requireAuth, validateRequest(salesImportValidateInput), async (req, res) => {
    try {
      if (!req.session.currentCompanyId) return res.status(400).json({ message: "No company selected" });
      const { locationId, items } = req.body;
      if (!locationId || !items || !Array.isArray(items)) {
        return res.status(400).json({ message: "Missing required fields" });
      }

      const errors: string[] = [];
      const warnings: string[] = [];
      const validatedItems: ValidatedPosImportItem[] = [];
      const location = await storage.getLocationById(locationId);
      if (!location || location.companyId !== req.session.currentCompanyId) {
        errors.push("Selected location not found");
        return res.json({ errors, warnings, validatedItems });
      }

      await storage.getAllStockItems(req.session.currentCompanyId!);
      for (const item of items) {
        const validatedItem = { ...item };
        const stockItem = await storage.getStockItemByCodeOrAlias(item.barcode, req.session.currentCompanyId!);
        if (!stockItem) {
          validatedItem.error = `Barcode '${item.barcode}' not found in stock items`;
          errors.push(`Row ${item.rowNum}: Barcode '${item.barcode}' not found`);
        } else {
          validatedItem.stockItemId = stockItem.id;
          validatedItem.stockItemName = stockItem.name;
          validatedItem.stockItemUom = stockItem.uom;

          const inventoryItem = await db
            .select()
            .from(inventory)
            .where(and(eq(inventory.stockItemId, stockItem.id), eq(inventory.locationId, locationId)))
            .limit(1);

          if (inventoryItem.length > 0) {
            const costPrice = toInventoryDecimal(inventoryItem[0].averageRate);
            const currentQty = toInventoryDecimal(inventoryItem[0].quantity);
            const saleQty = toInventoryDecimal(item.quantity);
            const remainingQty = subtractInventoryValues(currentQty, saleQty);
            validatedItem.costPrice = costPrice.toNumber();
            validatedItem.currentStock = currentQty.toNumber();
            validatedItem.remainingStock = remainingQty.toNumber();

            if (remainingQty.isNegative()) {
              validatedItem.warning = `Stock will go negative (${remainingQty.toFixed(2)} ${stockItem.uom})`;
              warnings.push(
                `${stockItem.name}: Stock will go negative (Current: ${currentQty.toFixed(2)}, Selling: ${saleQty.toFixed(2)}, Remaining: ${remainingQty.toFixed(2)} ${stockItem.uom})`
              );
            } else if (remainingQty.isZero()) {
              validatedItem.warning = "Stock will reach zero";
              warnings.push(
                `${stockItem.name}: Stock will reach zero (Current: ${currentQty.toFixed(2)}, Selling: ${saleQty.toFixed(2)} ${stockItem.uom})`
              );
            }
          } else {
            validatedItem.currentStock = 0;
            validatedItem.remainingStock = toInventoryDecimal(item.quantity).negated().toNumber();
            validatedItem.warning = "No stock at this location, will go negative";
            warnings.push(`${stockItem.name}: No stock at this location (Selling: ${item.quantity} ${stockItem.uom})`);
          }
        }
        validatedItems.push(validatedItem);
      }

      res.json({ errors, warnings, validatedItems });
    } catch (error: unknown) {
      logger.error("POS Import validation error:", { error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.post("/api/pos-import/import", requireAuth, validateRequest(posSalesImportInput), async (req, res) => {
    try {
      const posImportRequestResult = await validatePosImportRequest(req, res);
      if (posImportRequestResult.done) return posImportRequestResult.value;
      const {
        locationId,
        saleDate,
        items,
        cashAccountId,
        location,
        lockedPosCurrency,
        nativeRate,
        usdTimesRate,
        salesRevenueAccount,
      } = posImportRequestResult;

      const posImportSaleResult = await postPosImportSale(
        {
          items,
          lockedPosCurrency,
          nativeRate,
          usdTimesRate,
          locationId,
          saleDate,
          cashAccountId,
          salesRevenueAccount,
          location,
        },
        req,
        res
      );
      const { createdVoucher } = posImportSaleResult;

      if (location.whatsappGroupChatId) {
        const companyId = req.session.currentCompanyId!;
        const chatId = location.whatsappGroupChatId;
        const locationName = location.name;
        const importedLocationId = locationId;
        const importedSaleDate = saleDate;
        const voucherDate = createdVoucher.voucherDate;
        const voucherId = createdVoucher.id;
        const senderName = req.user?.username || "Import";
        const dateString = getClientDate(req);
        setImmediate(async () => {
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
        });
      }
    } catch (error: unknown) {
      if (sendBaleMirrorMovementRefusal(res, error)) return;
      if (error instanceof PosZmwRateError) {
        return res.status(error.statusCode).json({ code: error.code, message: error.message });
      }
      if (error instanceof HttpError && error.statusCode === 400) {
        return res.status(400).json({ message: getErrorMessage(error) });
      }
      logger.error("POS Import error:", { error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
  app.get("/api/pos-import/template", requireAuth, async (_req, res) => {
    try {
      const sampleData = [
        { Barcode: "BC001", Quantity: 5, Rate: 25.0 },
        { Barcode: "BC002", Quantity: 3, Rate: 35.5 },
        { Barcode: "BC003", Quantity: 10, Rate: 15.75 },
      ];
      const workbook = createWorkbook();
      jsonToSheet(workbook, sampleData, "POS Import");
      const buffer = await writeWorkbook(workbook);
      res.setHeader("Content-Disposition", "attachment; filename=POS_Import_Template.xlsx");
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.send(buffer);
    } catch (error: unknown) {
      logger.error("Template generation error:", { error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
