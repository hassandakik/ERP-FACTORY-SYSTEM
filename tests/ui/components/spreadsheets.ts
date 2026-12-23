import { utils } from "@/lib/excelHelper";

/** A real .xlsx file with one sheet holding `rows`, as a user would pick it. */
export async function spreadsheet(name: string, rows: Array<Record<string, unknown>>): Promise<File> {
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.json_to_sheet(rows), "Sheet1");
  return new File([await book.xlsx.writeBuffer()], name);
}
