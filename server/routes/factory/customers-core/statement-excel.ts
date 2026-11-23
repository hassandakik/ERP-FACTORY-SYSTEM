import { styleUniversalFinancialWorkbook } from "@shared/universal-excel/financialWorkbookStyle";
/**
 * factoryCustomersRoutes: FactoryCustomerStatementExcel endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { buildSafeFilename, contentDisposition } from "../../../lib/contentDisposition";
import { getClientDate } from "../../../lib/dateUtils";
import { requireAuth } from "../../../auth";
import { handleGetFactoryCustomersIdStatementExportExcelStep1 } from "./handleGetFactoryCustomersIdStatementExportExcelStep1";
import { handleGetFactoryCustomersIdStatementExportExcelStep2 } from "./handleGetFactoryCustomersIdStatementExportExcelStep2";

export function registerFactoryCustomerStatementExcelRoutes(app: Express) {
  // ── Customer Statement: Excel Export ────────────────────────────────────
  app.get("/api/factory/customers/:id/statement/export-excel", requireAuth, async (req: Request, res: Response) => {
    try {
      const step1Result = await handleGetFactoryCustomersIdStatementExportExcelStep1(req, res);
      if (step1Result.done) return step1Result.value;
      const {
        customerId,
        customer,
        dateFromXlsx,
        dateToXlsx,
        destFilterXlsx,
        openingBalance,
        openingSide,
        bfCombined,
        bfLedger,
        bfRunningXlsx,
        rows,
      } = step1Result;

      const step2Result = await handleGetFactoryCustomersIdStatementExportExcelStep2({
        rows,
        bfCombined,
        bfLedger,
        customer,
        openingBalance,
        openingSide,
        dateFromXlsx,
        dateToXlsx,
        destFilterXlsx,
        bfRunningXlsx,
      });
      const { closingLedger, closingNotInLedger, numFmt, allBorders, workbook, sheet, hdrRow } = step2Result;

      // The closing split: what the ledger holds, and what is not in it yet.
      for (const [label, value] of [
        ["of which in the ledger", closingLedger],
        ["of which not yet in the ledger", closingNotInLedger],
      ] as const) {
        const splitRow = sheet.addRow([
          "",
          "",
          label,
          "",
          value.greaterThan(0) ? value.toNumber() : null,
          value.lessThan(0) ? value.negated().toNumber() : null,
          "",
        ]);
        splitRow.eachCell((cell) => {
          cell.font = { italic: true };
          cell.border = allBorders;
        });
        splitRow.getCell(5).numFmt = numFmt;
        splitRow.getCell(6).numFmt = numFmt;
      }

      // Statement note (if set)
      if (customer.statementNote) {
        sheet.addRow([]);
        const noteRow = sheet.addRow(["Note:", customer.statementNote, "", "", "", ""]);
        sheet.mergeCells(`B${noteRow.number}:F${noteRow.number}`);
        noteRow.getCell(1).font = { bold: true, size: 10 };
        noteRow.getCell(2).font = { italic: true, size: 10 };
        noteRow.getCell(2).alignment = { wrapText: true, vertical: "top" };
        noteRow.height = Math.max(18, Math.ceil(customer.statementNote.length / 60) * 15);
      }

      // Build buffer BEFORE setting headers so ExcelJS errors can still return a clean JSON 500.
      styleUniversalFinancialWorkbook(workbook, [{ name: "Statement", headerRow: hdrRow.number }]);
      const xlsBuffer = Buffer.from(await workbook.xlsx.writeBuffer());
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader(
        "Content-Disposition",
        contentDisposition(
          buildSafeFilename([customer.legalName || customer.code || String(customerId), getClientDate(req)], "xlsx")
        )
      );
      res.setHeader("Content-Length", xlsBuffer.byteLength);
      res.end(xlsBuffer);
    } catch (error: unknown) {
      logger.error("Error exporting customer statement Excel:", { error: error });
      if (!res.headersSent) res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
