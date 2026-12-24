/** Read a downloaded workbook back as text, to check what the person gets. */
import ExcelJS from "exceljs";

/** Every non-empty row of `sheet`, each as its cell texts joined with " | ". */
export async function sheetText(blob: Blob, sheet: string): Promise<string[]> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await blob.arrayBuffer());
  const worksheet = book.getWorksheet(sheet);
  if (!worksheet) throw new Error(`No sheet ${sheet}; found ${book.worksheets.map((ws) => ws.name).join(", ")}`);
  const rows: string[] = [];
  worksheet.eachRow((row) => {
    const cells: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell) => cells.push(cell.text));
    rows.push(cells.join(" | "));
  });
  return rows;
}
