import { sendWorkbook } from "../../../excelHelper";
import type { Response } from "express";
import { formerStatementTables, type FormerRentalStatement } from "@shared/formerRentalStatement";
import { styleUniversalFinancialWorkbook } from "@shared/universal-excel/financialWorkbookStyle";
import { buildSafeFilename } from "../../../lib/contentDisposition";

export async function sendFormerRentalWorkbook(res: Response, statement: FormerRentalStatement) {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  const names = ["Contract", "Rent ledger", "Payment activity", "Guarantee vouchers"];
  const formats = formerStatementTables(statement).map((table, index) => {
    const sheet = workbook.addWorksheet(names[index]);
    sheet.addRow([table.title]);
    sheet.addRow(table.headers);
    for (const row of table.rows) sheet.addRow(row);
    sheet.columns = table.headers.map((header) => ({
      width: /note|description|value/i.test(header) ? 46 : 21,
    }));
    return { name: sheet.name, headerRow: 2 };
  });
  styleUniversalFinancialWorkbook(workbook, formats);
  const filename = buildSafeFilename(
    ["Former tenant", statement.tenant.tenantName, String(statement.tenant.contractId)],
    "xlsx"
  );
  await sendWorkbook(res, workbook, filename);
}
