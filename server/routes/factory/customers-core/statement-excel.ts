import type { Worksheet } from "exceljs";
import { sendFinancialReport } from "../../../services/companyReportWorkbook";
import { loadCompanyDocumentIdentity } from "../../../services/companyDocumentIdentity";
import { loadFileDates } from "../../../lib/fileDates";
/**
 * factoryCustomersRoutes: FactoryCustomerStatementExcel endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { buildSafeFilename } from "../../../lib/contentDisposition";
import { getClientDate } from "../../../lib/dateUtils";
import { requireAuth } from "../../../auth";
import { loadCustomerStatementExcelRows } from "./loadCustomerStatementExcelRows";
import { buildCustomerStatementWorkbook } from "./buildCustomerStatementWorkbook";

export function registerFactoryCustomerStatementExcelRoutes(app: Express) {
  // ── Customer Statement: Excel Export ────────────────────────────────────
  app.get("/api/factory/customers/:id/statement/export-excel", requireAuth, async (req: Request, res: Response) => {
    try {
      const customerStatementExcelRows = await loadCustomerStatementExcelRows(req, res);
      if (customerStatementExcelRows.done) return customerStatementExcelRows.value;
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
      } = customerStatementExcelRows;

      const identity = await loadCompanyDocumentIdentity(customer.companyId);
      const { closingLedger, closingNotInLedger, numFmt, allBorders, workbook, sheet, hdrRow } =
        await buildCustomerStatementWorkbook({
          printedOn: (await loadFileDates(req.session.userId)).day(new Date()),
          identity,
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

      if (customer.statementNote) addStatementNote(sheet, customer.statementNote);

      // Build buffer BEFORE setting headers so ExcelJS errors can still return a clean JSON 500.
      const fileName = buildSafeFilename(
        [customer.legalName || customer.code || String(customerId), getClientDate(req)],
        "xlsx"
      );
      await sendFinancialReport(res, workbook, fileName, identity.appearance, [
        { name: "Statement", headerRow: hdrRow.number },
      ]);
    } catch (error: unknown) {
      logger.error("Error exporting customer statement Excel:", { error: error });
      if (!res.headersSent) sendHttpError(res, error);
    }
  });
}

function addStatementNote(sheet: Worksheet, note: string): void {
  sheet.addRow([]);
  const noteRow = sheet.addRow(["Note:", note, "", "", "", ""]);
  sheet.mergeCells(`B${noteRow.number}:F${noteRow.number}`);
  noteRow.getCell(1).font = { bold: true, size: 10 };
  noteRow.getCell(2).font = { italic: true, size: 10 };
  noteRow.getCell(2).alignment = { wrapText: true, vertical: "top" };
  noteRow.height = Math.max(18, Math.ceil(note.length / 60) * 15);
}
