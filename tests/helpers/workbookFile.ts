/** Build a one-sheet .xlsx in memory (first row is the header), and read one back. */
import ExcelJS from "exceljs";

export type SheetCell = string | number | Date | null;

export async function workbookFile(rows: SheetCell[][], sheetName = "Sheet1"): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  book.addWorksheet(sheetName).addRows(rows);
  return Buffer.from(await book.xlsx.writeBuffer());
}

/** Every sheet of a downloaded workbook as rows of cell texts, keyed by sheet name. */
export async function readWorkbook(body: Buffer): Promise<Record<string, string[][]>> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(new Uint8Array(body).buffer);
  return Object.fromEntries(
    book.worksheets.map((sheet) => {
      const rows: string[][] = [];
      sheet.eachRow((row) => {
        const cells: string[] = [];
        row.eachCell({ includeEmpty: true }, (cell) => cells.push(cell.text));
        rows.push(cells);
      });
      return [sheet.name, rows];
    })
  );
}
