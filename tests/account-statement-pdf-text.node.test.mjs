import assert from "node:assert/strict";
import test from "node:test";
import { tsImport } from "tsx/esm/api";

const { statementPdfParticulars } = await tsImport("../server/lib/renderAccountStatementPdf.ts", import.meta.url);

test("statement particulars preserve amounts after tabs and keep voucher line breaks", () => {
  assert.equal(
    statementPdfParticulars("Cash\t$2,800.00\r\nWhish\t\t$59\nAbod x 11\t$55"),
    "Cash $2,800.00\nWhish $59\nAbod x 11 $55"
  );
});

test("ordinary multilingual particulars remain unchanged", () => {
  const text = "Reçu  $750\nدفعة $302";
  assert.equal(statementPdfParticulars(text), text);
});
