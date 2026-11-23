// Extracted from ./statement-pdf.ts

export function handleGetFactoryCustomersIdStatementExportPdfStep3() {
  const colW = [75, 70, 100, 95, 88, 87] as const;
  const colHdr = ["Date", "Type", "Container", "Particulars", "Debit (Dr)", "Credit (Cr)"];
  const colAlignArr: Array<"left" | "right"> = ["left", "left", "left", "left", "right", "right"];

  const CP = 3; // cell horizontal padding each side
  const ROW_PAD = 3; // vertical padding top+bottom per row
  return { colW, colHdr, colAlignArr, CP, ROW_PAD };
}
