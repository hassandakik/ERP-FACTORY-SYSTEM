import { sendFinancialReport } from "../../../services/companyReportWorkbook";
import type { Response } from "express";
import { formerStatementTables, type FormerRentalStatement } from "@shared/formerRentalStatement";
import { buildSafeFilename } from "../../../lib/contentDisposition";

export async function sendFormerRentalWorkbook(res: Response, statement: FormerRentalStatement, companyId: number) {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  const names = ["Contract", "Rent ledger", "Payment activity", "Guarantee vouchers"];
  const formats = formerStatementTables(statement).map((table, index) => {
    const sheet = workbook.addWorksheet(names[index]);
    sheet.addRow([table.title]);
    sheet.addRow(table.headers);
    for (const row of table.rows) sheet.addRow(row);
    sheet.columns = table.headers.map((header) => ({
      width: /note|description|value/i.test(header) ? 46 : header === "Period" ? 42 : 21,
    }));
    return { name: sheet.name, headerRow: 2 };
  });
  const filename = buildSafeFilename(
    ["Former tenant", statement.tenant.tenantName, String(statement.tenant.contractId)],
    "xlsx"
  );
  await sendFinancialReport(res, workbook, filename, companyId, formats);
}
