import type { Response } from "express";
import { formerStatementTables, type FormerRentalStatement } from "@shared/formerRentalStatement";
import { styleUniversalFinancialWorkbook } from "@shared/universal-excel/financialWorkbookStyle";
import { buildSafeFilename, contentDisposition } from "../../../lib/contentDisposition";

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
  const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
  const filename = buildSafeFilename(
    ["Former tenant", statement.tenant.tenantName, String(statement.tenant.contractId)],
    "xlsx"
  );
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", contentDisposition(filename));
  res.setHeader("Content-Length", bytes.byteLength);
  res.end(bytes);
}
