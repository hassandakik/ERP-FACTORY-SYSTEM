/**
 * Credit-sales Excel-import routes.
 *
 * Parse / validate / import for credit-sales spreadsheets, plus the template
 * download. Extracted from importRoutes.ts as a sub-registrar; behaviour is
 * unchanged.
 */
import { contentDisposition } from "../../lib/contentDisposition";
import type { Express } from "express";
import { requireAuth } from "../../auth";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { createWorkbook, jsonToSheet, writeWorkbook } from "../../excelHelper";
import { registerCreditSalesImportPreviewRoutes } from "./registerCreditSalesImportPreviewRoutes";
import { registerCreditSalesImportCommitRoutes } from "./registerCreditSalesImportCommitRoutes";

export function registerCreditSalesImportRoutes(app: Express) {
  registerCreditSalesImportPreviewRoutes(app);
  registerCreditSalesImportCommitRoutes(app);
  registerCreditSalesImportTemplateRoutes(app);
}

function registerCreditSalesImportTemplateRoutes(app: Express) {
  // Download sample Credit Sales import template
  app.get("/api/credit-sales-import/template", requireAuth, async (_req, res) => {
    try {
      const sampleData = [
        {
          Barcode: "BC001",
          Quantity: 5,
          Rate: 25.0,
        },
        {
          Barcode: "BC002",
          Quantity: 3,
          Rate: 35.5,
        },
        {
          Barcode: "BC003",
          Quantity: 10,
          Rate: 15.75,
        },
      ];

      const workbook = createWorkbook();
      jsonToSheet(workbook, sampleData, "Credit Sales Import");

      const buffer = await writeWorkbook(workbook);

      res.setHeader("Content-Disposition", contentDisposition("Credit_Sales_Import_Template.xlsx"));
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.send(buffer);
    } catch (error: unknown) {
      logger.error("Template generation error:", { error: error });
      sendHttpError(res, error);
    }
  });
}
